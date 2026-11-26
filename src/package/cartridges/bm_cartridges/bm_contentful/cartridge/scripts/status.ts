"use strict";

import Resource = require("int_contentful/cartridge/scripts/uiResources");
import service = require("int_contentful/cartridge/scripts/services/cdaService");
import diagnostics = require("int_contentful/cartridge/scripts/diagnostics");

/** Probe the configured API with stable status codes and localized, content-free display messages. */
function probe(site: dw.system.Site, preview: boolean) {
    const config = preview ? service.getPreviewConfig({ site }) : service.getConfig({ site });
    // Missing optional connection settings mean unconfigured, not a failed network probe.
    if (!config.spaceId || !config.token) {
        return {
            mode: Resource.msg(preview ? "mode.preview" : "mode.delivery", "contentfulManagement", null),
            state: "notConfigured",
            detail: Resource.msg("connection.missing", "contentfulManagement", null),
        };
    }
    const result = {
        mode: Resource.msg(preview ? "mode.preview" : "mode.delivery", "contentfulManagement", null),
        state: "unavailable",
        detail: Resource.msg("connection.unavailable", "contentfulManagement", null),
    };
    try {
        const response = preview ? service.fetchPreviewContentTypes({ site }) : service.fetchContentTypes({ site });
        // Result is native; object is untrusted JSON and must demonstrate a collection response.
        if (response.ok && response.object && Array.isArray(response.object.items)) {
            result.state = "connected";
            result.detail = Resource.msg("connection.connected", "contentfulManagement", null);
        } else if (response.error === 401 || response.error === 403) {
            result.detail = Resource.msg("connection.denied", "contentfulManagement", null);
        } else if (response.error === 404) {
            result.detail = Resource.msg("connection.notFound", "contentfulManagement", null);
        } else if (response.error === 429) {
            result.detail = Resource.msg("connection.rateLimit", "contentfulManagement", null);
        }
        // Native Result.error is an integer, but framework failures use non-HTTP codes.
        if (!response.ok && response.error >= 100 && response.error <= 599) {
            result.detail = Resource.msgf(
                "connection.http",
                "contentfulManagement",
                null,
                result.detail,
                response.error
            );
        }
    } catch (error) {
        diagnostics.log("warn", "management.probe_failed", { errorType: diagnostics.errorType(error) });
    }
    return result;
}
export = { probe };
