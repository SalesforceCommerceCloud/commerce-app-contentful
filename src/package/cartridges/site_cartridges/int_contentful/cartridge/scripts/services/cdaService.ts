/**
 * Copyright 2026 Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

"use strict";

/**
 * Contentful Content Delivery API (CDA) service wrapper.
 *
 * All outbound traffic goes through the SFCC service framework
 * (dw/svc/LocalServiceRegistry) — never dw.net.HTTPClient directly — so that
 * the rate limiting and circuit breaker configured on the `contentful.cda.api`
 * service profile (see impex/install/services.xml) govern every call.
 *
 * Connection settings are read from custom site preferences configured by the
 * merchant in Business Manager (see impex/install/meta). The CDA token is
 * stored in the selected site’s service credential password and is never logged.
 */

import LocalServiceRegistry = require("dw/svc/LocalServiceRegistry");
import Site = require("dw/system/Site");
import HTTPService = require("dw/svc/HTTPService");
import Result = require("dw/svc/Result");
import HTTPClient = require("dw/net/HTTPClient");

import credentials = require("./credentials");

import diagnostics = require("../diagnostics");

interface ConfigOptions {
    site?: Site;
    limit?: number;
}
interface ConnectionConfig {
    spaceId: string;
    environment: string;
    host: string;
    token: string;
    /** Selected site's native credential ID, bound to the governed service before the request. */
    credentialId: string;
    resource?: "content_types" | "assets" | "entries";
    limit?: number;
    skip?: number;
    typeIds?: string[];
    mimeGroup?: "image" | "video";
    assetId?: string;
    entryId?: string;
    query?: string;
    order?: string;
}
interface EntryOptions {
    site?: Site;
    query?: string;
    entryId?: string;
    offset?: number;
}
interface AssetOptions {
    site?: Site;
    query?: string;
    assetId?: string;
    offset?: number;
}
interface ContentType {
    sys: { id: string };
    name?: string;
    displayField?: string;
}
interface Entry {
    sys: { id: string; contentType: { sys: { id: string } } };
    fields: { [key: string]: unknown };
}
interface MediaAsset {
    sys: { id: string };
    fields: {
        title?: string;
        description?: string;
        file?: {
            contentType: string;
            url: string;
            fileName?: string;
            details?: { size?: number; image?: { width: number; height: number } };
        };
    };
}
interface MediaSummary {
    id: string;
    label: string;
    description: string;
    contentType: string;
    url: string;
    fileName?: string;
    fileSize?: number;
    width?: number;
    height?: number;
}

const SERVICE_ID = "contentful.cda.api";

/**
 * Resolve non-secret site preferences and only the selected API’s credential password.
 *
 * @param options - Optional explicit site selection; defaults to the current site.
 * @param kind - Contentful API whose host and native credential should be resolved.
 * @returns Server-only connection settings, including the selected credential's password and native binding ID.
 * @remarks Missing credentials yield an empty token; neither API falls back to the other's credential.
 */
function connectionConfig(options: ConfigOptions | undefined, kind: "preview" | "delivery"): ConnectionConfig {
    const site = options?.site ?? Site.getCurrent();
    const prefs = site.getPreferences().getCustom();
    const credential = credentials.get(site, kind);
    const deliveryHost = prefs.contentfulHost || "cdn.contentful.com";
    let host = deliveryHost;
    if (kind === "preview") {
        host =
            prefs.contentfulPreviewHost ||
            (deliveryHost === "cdn.eu.contentful.com" ? "preview.eu.contentful.com" : "preview.contentful.com");
    }
    return {
        spaceId: prefs.contentfulSpaceId || "",
        environment: prefs.contentfulEnvironment || "master",
        host,
        token: credential?.getPassword() || "",
        credentialId: credentials.id(site, kind),
    };
}
/**
 * Resolve the selected site's Delivery connection without consulting Preview credentials.
 *
 * @param options - Optional explicit site selection; defaults to the current site.
 * @returns Server-only Delivery settings; an empty token means the credential is unavailable or unset.
 */
function getConfig(options?: ConfigOptions): ConnectionConfig {
    return connectionConfig(options, "delivery");
}
/**
 * Resolve the selected site's Preview connection without consulting Delivery credentials.
 *
 * @param options - Optional explicit site selection; defaults to the current site.
 * @returns Server-only Preview settings with a regional default host when no Preview host is configured.
 */
function getPreviewConfig(options?: ConfigOptions): ConnectionConfig {
    return connectionConfig(options, "preview");
}

/**
 * Create the CDA service. The request builder receives the resolved config and
 * targets entries, assets or the content-type collection; the response parser returns parsed JSON.
 * @returns {dw.svc.Service} configured service instance
 */
function createService() {
    return LocalServiceRegistry.createService<HTTPService>(SERVICE_ID, {
        /**
         * Build an authenticated GET for the selected resource. Assets use their own
         * media MIME filter and optional ID/search/order parameters, without entry
         * content-type or include parameters. Use the resolved server-side credentials.
         */
        createRequest(svc: HTTPService, config: ConnectionConfig) {
            const contentTypes = config.resource === "content_types";
            const assets = config.resource === "assets";
            let resource = assets ? "assets" : "entries";
            if (contentTypes) {
                resource = "content_types";
            }
            const path = `/spaces/${encodeURIComponent(config.spaceId)}/environments/${encodeURIComponent(config.environment)}/${resource}`;
            let query = `?limit=${config.limit || 1}&skip=${config.skip || 0}`;
            if (contentTypes && config.typeIds) {
                query += `&sys.id[in]=${encodeURIComponent(config.typeIds.join(","))}`;
            }
            if (assets) {
                query += `&mimetype_group=${config.mimeGroup || "image"}`;
                if (config.assetId) {
                    query += `&sys.id=${encodeURIComponent(config.assetId)}`;
                }
                if (config.order) {
                    query += `&order=${encodeURIComponent(config.order)}`;
                }
                if (config.query) {
                    query += `&query=${encodeURIComponent(config.query)}`;
                }
            }
            if (!contentTypes && !assets) {
                query += "&include=0";
                if (config.entryId) {
                    query += `&sys.id=${encodeURIComponent(config.entryId)}`;
                }
                if (config.order) {
                    query += `&order=${encodeURIComponent(config.order)}`;
                }
                if (config.query) {
                    query += `&query=${encodeURIComponent(config.query)}`;
                }
            }

            svc.setURL(`https://${config.host}${path}${query}`);
            svc.setRequestMethod("GET");
            svc.setAuthentication("NONE");
            svc.addHeader("Authorization", `Bearer ${config.token}`);
            svc.addHeader("Content-Type", "application/json");
            return null;
        },
        parseResponse(svc: HTTPService, response: HTTPClient) {
            return JSON.parse(response.text);
        },
        filterLogMessage(msg: string) {
            // Redact bearer tokens from communication logs.
            return msg.replace(/Bearer [^\r\n"]+/g, "Bearer ***");
        },
    });
}

function callService(config: ConnectionConfig, svc?: HTTPService): Result {
    const started = Date.now();
    const details: Parameters<typeof diagnostics.log>[2] = {
        serviceId: SERVICE_ID,
        spaceId: config.spaceId,
        environment: config.environment,
        resource: config.resource || "entries",
        skip: config.skip || 0,
    };
    diagnostics.log("debug", "service.request", details);
    try {
        const service = svc || createService();
        service.setCredentialID(config.credentialId);
        const result = service.call(config);
        details.durationMs = Date.now() - started;
        details.httpStatus = result.error;
        details.ok = result.ok;
        // Result status/reasons are framework enums, not provider response text.
        details.serviceStatus = result.status;
        details.unavailableReason = result.unavailableReason;
        diagnostics.log(details.ok ? "debug" : "error", "service.result", details);
        return result;
    } catch (error) {
        details.durationMs = Date.now() - started;
        details.errorType = diagnostics.errorType(error);
        diagnostics.log("error", "service.exception", details);
        throw error;
    }
}

/** List available content types without depending on any configured model, slug or mappings. */
function fetchContentTypes(options?: ConfigOptions) {
    const config = getConfig(options);
    config.resource = "content_types";
    config.limit = options?.limit || 1;
    return callService(config);
}

/** Explicit Preview connectivity probe for the BM Status page; the CAP hook uses fetchContentTypes. */
function fetchPreviewContentTypes(options?: ConfigOptions) {
    const config = getPreviewConfig(options);
    config.resource = "content_types";
    config.limit = options?.limit || 1;
    return callService(config);
}

/** Missing connection settings mean no authenticated provider request can be made. */
function validatePickerConfig(config: ConnectionConfig) {
    if (!config.spaceId || !config.token) {
        throw new Error("Missing Contentful configuration");
    }
}

/** Read schemas only for the bounded set of types in an entry result. */
function fetchPickerTypes(config: ConnectionConfig, ids: string[], svc: HTTPService): { [id: string]: ContentType } {
    const types: { [id: string]: ContentType } = Object.create(null);
    for (let offset = 0; offset < ids.length; offset += 100) {
        let batch = ids.slice(offset, offset + 100);
        let result = callService(
            Object.assign({}, config, {
                resource: "content_types",
                typeIds: batch,
                limit: 100,
            }),
            svc
        );
        // JSON parsing alone does not establish a collection; validate it before traversal.
        if (!result.ok || !result.object || !Array.isArray(result.object.items)) {
            throw new Error("Contentful type metadata unavailable");
        }
        result.object.items.slice(0, 100).forEach((type: ContentType) => {
            // Provider metadata IDs are opaque and the sys.id[in] query scopes this response.
            types[type.sys.id] = type;
        });
    }
    return types;
}

/**
 * Published-entry discovery for the BM picker. Search text never enters diagnostics;
 * credentials and complete upstream entries never enter the JSON response.
 * A saved entryId is resolved without a text-search fallback.
 * @param {{site?: dw.system.Site, query?: string, entryId?: string, offset?: number}} [options] search inputs
 */
function searchContentEntries(options?: EntryOptions) {
    options = options || {};
    const site = options.site || Site.getCurrent();
    const empty = { items: [], hasMore: false, nextOffset: null, contentTypeNames: {} };
    const config = getConfig({ site });
    validatePickerConfig(config);
    // BM owns request parsing; callers supply typed options and IDs remain opaque.
    const query = options.query || "";
    const entryId = options.entryId || "";
    const offset = options.offset || 0;
    const svc = createService();
    function read(overrides: Partial<ConnectionConfig>) {
        const requestConfig = Object.assign({}, config, overrides);
        const result = callService(requestConfig, svc);
        const data = result.object;
        // Arbitrary successful JSON must not become a pageable Contentful collection.
        if (!result.ok || !data || !Array.isArray(data.items) || !Number.isInteger(data.total) || data.total < 0) {
            throw new Error("Contentful lookup failed");
        }
        return data;
    }
    function summarize(items: Entry[], hasMore: boolean, nextOffset: number | null) {
        // Entry and content-type IDs come from the provider collection contract;
        // revalidating a local grammar would silently hide legitimate provider IDs.
        const ids: string[] = [];
        items.forEach((entry) => {
            const id = entry.sys.contentType.sys.id;
            if (!ids.includes(id)) {
                ids.push(id);
            }
        });
        let types: { [id: string]: ContentType } = Object.create(null);
        try {
            types = fetchPickerTypes(config, ids, svc);
        } catch (error) {
            diagnostics.log("warn", "picker.content_types_unavailable", { errorType: diagnostics.errorType(error) });
        }
        const contentTypeNames = Object.create(null);
        const summaries = items.map((entry) => {
            const contentType = entry.sys.contentType.sys.id;
            const type = types[contentType];
            if (type && type.name && type.name.trim()) {
                contentTypeNames[contentType] = type.name.trim();
            }
            const label = type && entry.fields[type.displayField];
            return {
                id: entry.sys.id,
                contentType,
                label: typeof label === "string" && label.trim() ? label : entry.sys.id,
            };
        });
        return { items: summaries, hasMore, nextOffset, contentTypeNames };
    }
    // A blank picker offers a bounded recent set across all content types, never a
    // complete catalog preload. CDA timestamps reflect the published version.
    if (!query && !entryId) {
        if (offset) {
            return empty;
        }
        const recent = read({ limit: 100, skip: 0, order: "-sys.updatedAt,sys.id" });
        return summarize(recent.items.slice(0, 100), recent.total > 100, null);
    }
    const id = entryId || (!offset ? query : "");
    if (id) {
        const exact = read({ entryId: id, limit: 1, skip: 0 });
        // The provider's sys.id filter establishes identity, as it does for asset hydration.
        // Exact saved selections do not depend on storefront rendering configuration.
        if (exact.items.length || entryId) {
            return summarize(exact.items.slice(0, 1), false, null);
        }
    }
    // Contentful ignores tokens shorter than two characters. Do not send a
    // whitespace/punctuation-only or single-letter-token query as a catalog search.
    const terms = query.split(/[\s.,!?;:'"()[\]{}<>/\\|@#$%^&*+=~`_-]+/);
    if (!terms.some((term) => term.length >= 2)) {
        return empty;
    }
    const data = read({ query, limit: 25, skip: offset });
    const next = offset + Math.min(data.items.length, 25);
    const hasMore = data.items.length > 0 && next < data.total && next <= 10000;
    const result = summarize(data.items.slice(0, 25), hasMore, hasMore ? next : null);
    diagnostics.log("info", "picker.loaded", { itemCount: result.items.length, skip: offset });
    return result;
}

/**
 * Browse/search a published media type using the selected site's Delivery credentials,
 * independently of entry mappings. assetId performs exact saved-ID
 * hydration with no text fallback; otherwise return up to 24 recent/text-matched assets
 * per page with bounded offsets. Queries containing only short tokens return no results.
 * Trust the collection/MIME query contract and skip assets without a file URL.
 * Return only the display metadata needed by the picker, preserving provider values.
 * Pagination advances by upstream item count, including assets omitted by filtering.
 * BM validates request parameters once; throw for absent configuration or upstream failures rather than treating them
 * as empty results; never return credentials or raw responses to the browser.
 * @param {{site?: dw.system.Site, query?: string, assetId?: string, offset?: number}|undefined} options search inputs
 * @param {string} mimeGroup image or video, supplied only by the public wrappers
 */
function searchMediaAssets(options: AssetOptions | undefined, mimeGroup: "image" | "video") {
    options = options || {};
    const config = getConfig({ site: options.site || Site.getCurrent() });
    validatePickerConfig(config);
    // BM owns request parsing; callers supply typed options and IDs remain opaque.
    const query = options.query || "";
    const assetId = options.assetId || "";
    const offset = options.offset === undefined ? 0 : options.offset;
    const empty = { items: [], hasMore: false, nextOffset: null };
    // Contentful ignores short tokens; never turn those queries into catalog lists.
    const terms = query.split(/[\s.,!?;:'"()[\]{}<>/\\|@#$%^&*+=~`_-]+/);
    if (query && !terms.some((term) => term.length >= 2)) {
        return empty;
    }
    const requestConfig: ConnectionConfig = Object.assign({}, config, {
        resource: "assets" as const,
        mimeGroup,
        limit: assetId ? 1 : 24,
        skip: assetId ? 0 : offset,
        assetId,
        query,
        order: "-sys.updatedAt,sys.id",
    });
    const result = callService(requestConfig);
    if (!result.ok) {
        throw new Error("Contentful assets unavailable");
    }
    const data = result.object;
    const items: MediaSummary[] = [];
    data.items.slice(0, assetId ? 1 : 24).forEach((asset: MediaAsset) => {
        const id = asset.sys.id;
        const fields = asset.fields;
        const file = fields.file;
        // /assets and mimetype_group already establish resource type and media kind.
        // Skip only assets without a usable file; preserve the API's URL and metadata.
        if (!file || !file.url) {
            return;
        }
        const item: MediaSummary = {
            id,
            label: (fields.title || "").trim() || id,
            description: fields.description || "",
            contentType: file.contentType,
            url: file.url,
            fileName: file.fileName,
            fileSize: file.details && file.details.size,
        };
        // Dimensions are optional image metadata, not video metadata.
        const image = mimeGroup === "image" && file.details && file.details.image;
        if (image) {
            item.width = image.width;
            item.height = image.height;
        }
        items.push(item);
    });
    const next = offset + Math.min(data.items.length, 24);
    const hasMore = !assetId && data.items.length > 0 && next < data.total && next <= 10000;
    diagnostics.log("info", mimeGroup === "video" ? "picker.videos_loaded" : "picker.assets_loaded", {
        itemCount: items.length,
        skip: offset,
    });
    return { items, hasMore, nextOffset: hasMore ? next : null };
}

/**
 * Browse or hydrate published image assets, retaining the existing image-picker API.
 * @param {{site?: dw.system.Site, query?: string, assetId?: string, offset?: number}} [options] search inputs
 */
function searchContentAssets(options?: AssetOptions) {
    return searchMediaAssets(options, "image");
}

/**
 * Browse or hydrate published video assets without assuming image transforms or video metadata.
 * @param {{site?: dw.system.Site, query?: string, assetId?: string, offset?: number}} [options] search inputs
 */
function searchContentVideoAssets(options?: AssetOptions) {
    return searchMediaAssets(options, "video");
}

export = {
    searchContentVideoAssets,
    searchContentAssets,
    searchContentEntries,
    getConfig,
    getPreviewConfig,
    createService,
    fetchContentTypes,
    fetchPreviewContentTypes,
    SERVICE_ID,
};
