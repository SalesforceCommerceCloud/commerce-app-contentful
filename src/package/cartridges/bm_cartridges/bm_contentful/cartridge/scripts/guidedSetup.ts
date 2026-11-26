"use strict";

import siteSelection = require("./site");
const { getSelectedSite } = siteSelection;
import CSRFProtection = require("dw/web/CSRFProtection");
import Resource = require("int_contentful/cartridge/scripts/uiResources");
import Registry = require("dw/svc/LocalServiceRegistry");
import configuration = require("./configuration");
import status = require("./status");
import type ConfigurationContracts = require("../static/default/contentful/configuration-contracts");
import preferences = require("./preferences");
import diagnostics = require("int_contentful/cartridge/scripts/diagnostics");
/** Accepted request actions; checked before temporary session or provider access. */
const SUPPORTED_ACTIONS = new Set(["cancel", "connect", "resume", "options", "save", "checkCredential"]);
/** Accepted API selections for the native credential connectivity check. */
const CREDENTIAL_KINDS = new Set(["delivery", "preview"]);
const SESSION_KEY = "contentfulGuidedSetup";
const TTL = 15 * 60 * 1000;
const ERROR_MESSAGES = {
    request_denied: "setup.requestDenied",
    site_required: "setup.siteRequired",
    site_changed: "setup.siteChanged",
    setup_expired: "setup.expired",
    credential_invalid: "setup.credentialInvalid",
    management_unauthorized: "setup.managementUnauthorized",
    contentful_busy: "setup.contentfulBusy",
    spaces_denied: "setup.spacesDenied",
    spaces_failed: "setup.spacesFailed",
    options_denied: "setup.optionsDenied",
    options_failed: "setup.optionsFailed",
    space_unavailable: "setup.spaceUnavailable",
    key_unavailable: "setup.keyUnavailable",
    key_failed: "setup.keyFailed",
    save_failed: "setup.saveFailed",
    delivery_not_enabled: "setup.deliveryNotEnabled",
};

/** Region defaults describe provider endpoints, not restrictions on manually configured hosts. */
function hosts(region) {
    const suffix = region === "eu" ? "eu.contentful.com" : "contentful.com";
    return { management: `api.${suffix}`, delivery: `cdn.${suffix}`, preview: `preview.${suffix}` };
}
/** Govern Management API requests; redact entire communication logs, including key responses. */
function get(host, path, token) {
    const result = Registry.createService("contentful.management.api", {
        createRequest(svc) {
            svc.setURL(`https://${host}${path}`);
            svc.setRequestMethod("GET");
            svc.setAuthentication("NONE");
            svc.addHeader("Authorization", `Bearer ${token}`);
            return null;
        },
        parseResponse(svc, client) {
            return JSON.parse(client.text);
        },
        getRequestLogMessage() {
            return "Contentful guided setup request (redacted)";
        },
        getResponseLogMessage() {
            return "Contentful guided setup response (redacted)";
        },
        filterLogMessage() {
            return "Contentful guided setup communication (redacted)";
        },
    }).call();
    // Only successful JSON bodies enter discovery; classify failed requests by their native status.
    if (!result.ok || !result.object) {
        throw Object.assign(new Error("Contentful setup request failed"), { httpStatus: result.error });
    }
    return result.object;
}
/** Fixed codes describe our operation and HTTP status, never upstream response bodies. */
function failure(code) {
    return Object.assign(new Error("Contentful setup failed"), { code });
}
function managementRead(stage, work) {
    try {
        return work();
    } catch (error) {
        if (error.httpStatus === 401) {
            throw failure("management_unauthorized");
        }
        if (error.httpStatus === 429) {
            throw failure("contentful_busy");
        }
        if ([403, 404].includes(error.httpStatus)) {
            if (stage === "options") {
                throw failure(error.httpStatus === 403 ? "options_denied" : "space_unavailable");
            }
            if (stage === "spaces") {
                throw failure(error.httpStatus === 403 ? "spaces_denied" : "spaces_failed");
            }
            throw failure(`${stage}_unavailable`);
        }
        throw failure(`${stage}_failed`);
    }
}
/** Collect at most ten discovery pages, failing instead of silently omitting available choices. */
function collection(host, path, token) {
    let items = [];
    for (let skip = 0; skip < 10000; skip += 1000) {
        let page = get(host, `${path}?limit=1000&skip=${String(skip)}`, token);
        // JSON parsing alone does not establish a collection: a bad total could terminate discovery early.
        if (!Array.isArray(page.items) || !Number.isInteger(page.total)) {
            throw new Error("Invalid collection");
        }
        items = items.concat(page.items);
        if (items.length >= page.total) {
            return items;
        }
        if (page.items.length === 0) {
            break;
        }
    }
    throw new Error("Contentful collection exceeds setup pagination bounds");
}
/** Environment IDs also identify alias grants; never expand an alias into its target. */
function grants(key) {
    return key.environments.map((link) => link.sys.id);
}
/** Return only non-secret key metadata; the browser uses grant IDs to filter its choices. */
function keyChoices(items, spaceId) {
    return items.map((key) => ({
        id: key.sys.id,
        spaceId,
        label: key.name || key.sys.id,
        environments: grants(key),
    }));
}
/** A credential is required; CR/LF would split its Authorization header. Export encoding is separate. */
function secret(value) {
    if (!value || /[\r\n]/.test(value)) {
        throw new Error("Invalid key");
    }
    return value;
}
/**
 * Authenticated Configuration-module POST endpoint for temporary PAT-assisted setup.
 * The credential stays in the BM privacy session; access is site-bound and expires
 * after 15 minutes. Saving/cancelling, provider 401 or a later expired-flow request
 * discards our copy. This does not revoke or manage the user's PAT, and the token
 * never becomes a site preference.
 * Every provider operation is a GET; only explicit connection saves write local BM settings.
 */
function execute(request: dw.system.Request, response: dw.system.Response, session: dw.system.Session) {
    response.setContentType("application/json");
    response.setExpires(0);
    function send(status, body) {
        response.setStatus(status);
        response.getWriter().print(JSON.stringify(body));
    }
    // Module permission does not establish POST/CSRF safety; credentials also require a live BM session.
    if (!session.userAuthenticated || request.httpMethod !== "POST" || !CSRFProtection.validateRequest()) {
        send(403, { code: "request_denied", error: Resource.msg("setup.requestDenied", "contentfulManagement", null) });
        return;
    }
    const site = getSelectedSite();
    if (!site) {
        send(400, { code: "site_required", error: Resource.msg("setup.siteRequired", "contentfulManagement", null) });
        return;
    }
    function parameter(key) {
        return request.httpParameterMap.get(key).getStringValue("");
    }
    try {
        const action = parameter("action");
        // Reject unsupported actions before inspecting session state or calling the provider.
        if (!SUPPORTED_ACTIONS.has(action)) {
            throw new Error("Invalid action");
        }
        // This check needs BM authorization/CSRF, but no PAT or live discovery session.
        if (action === "checkCredential") {
            // An open native editor can outlive BM’s selected-site context. The browser
            // supplies only a stale-page guard; it never selects the site or credential.
            if (parameter("expectedSiteId") !== site.getID()) {
                throw failure("site_changed");
            }
            const kind = parameter("kind");
            if (!CREDENTIAL_KINDS.has(kind)) {
                throw new Error("Invalid credential kind");
            }
            const target = configuration.credentialTargets(site).find((item) => item.kind === kind);
            send(200, Object.assign({}, status.probe(site, kind === "preview"), { isSet: target.isSet }));
            return;
        }
        if (action === "cancel") {
            session.privacy[SESSION_KEY] = null;
            send(200, {});
            return;
        }
        if (action === "connect") {
            // A new attempt replaces the old credential even when its replacement is invalid.
            // Do not retain a submitted PAT until Contentful confirms a readable collection.
            session.privacy[SESSION_KEY] = null;
            // Keep this connect-action selection distinct from the endpoint hosts
            // used by later actions.
            let selectedRegion = parameter("region");
            // These choices select the supported provider endpoint defaults, not token syntax.
            if (!["us", "eu"].includes(selectedRegion)) {
                throw new Error("Invalid region");
            }
            let token;
            try {
                token = secret(parameter("personalAccessToken"));
            } catch (error) {
                throw Object.assign(error, { code: "credential_invalid" });
            }
            managementRead("spaces", () => {
                const spaces = get(hosts(selectedRegion).management, "/spaces?limit=1", token);
                // A successful HTTP/JSON response alone does not establish the discovery contract.
                if (!Array.isArray(spaces.items) || !Number.isInteger(spaces.total) || spaces.total < 0) {
                    throw new Error("Invalid space collection");
                }
            });
            session.privacy[SESSION_KEY] = JSON.stringify({
                token,
                region: selectedRegion,
                siteId: site.getID(),
                expires: Date.now() + TTL,
            });
            send(200, { connected: true });
            return;
        }
        const raw = session.privacy[SESSION_KEY];
        let flow = raw ? JSON.parse(raw) : null;
        // Temporary authorization cannot cross merchant sites or outlive this short setup session.
        if (!flow || flow.siteId !== site.getID() || flow.expires <= Date.now()) {
            session.privacy[SESSION_KEY] = null;
            if (action === "resume") {
                send(200, { connected: false });
                return;
            }
            throw failure("setup_expired");
        }
        let region = hosts(flow.region);
        if (action === "resume") {
            send(200, {
                connected: true,
                spaces: managementRead("spaces", () => collection(region.management, "/spaces", flow.token)).map(
                    (space) => ({
                        id: space.sys.id,
                        label: space.name || space.sys.id,
                    })
                ),
            });
            return;
        }
        const space = parameter("spaceId");
        // Both discovery and saving need a selected space; IDs remain opaque until URL construction.
        if (!space) {
            throw new Error("Missing space");
        }
        const base = `/spaces/${encodeURIComponent(space)}`;
        if (action === "options") {
            const discovered = managementRead("options", () => ({
                keys: keyChoices(collection(region.management, `${base}/api_keys`, flow.token), space),
                aliases: collection(region.management, `${base}/environment_aliases`, flow.token),
                environments: collection(region.management, `${base}/environments`, flow.token),
            }));
            const keys = discovered.keys;
            const aliases = discovered.aliases;
            const environments = discovered.environments;
            send(200, {
                keys,
                aliases: aliases.map((item) => ({ id: item.sys.id, label: item.sys.id })),
                // An alias may also appear in the environment collection; show it only as an alias.
                environments: environments
                    .filter((item) => !aliases.some((alias) => alias.sys.id === item.sys.id))
                    .map((item) => ({
                        id: item.sys.id,
                        label: item.name && item.name !== item.sys.id ? `${item.name} (${item.sys.id})` : item.sys.id,
                    })),
            });
            return;
        }
        const keyId = parameter("keyId");
        const environment = parameter("environment");
        // Reject incomplete selections before fetching keys or persisting settings.
        if (!keyId || !environment) {
            throw new Error("Missing key or environment");
        }
        // Re-read key metadata and grants: they may have changed since discovery.
        const key = managementRead("key", () =>
            get(region.management, `${base}/api_keys/${encodeURIComponent(keyId)}`, flow.token)
        );
        if (!grants(key).includes(environment)) {
            throw Object.assign(new Error("Environment not enabled for key"), { code: "delivery_not_enabled" });
        }
        const delivery = secret(key.accessToken);
        const values: Record<string, string> = {
            contentfulSpaceId: space,
            contentfulEnvironment: environment,
            contentfulHost: region.delivery,
            contentfulPreviewHost: region.preview,
        };
        const targets = configuration.credentialTargets(site);
        const credentials: ConfigurationContracts.SetupCredential[] = [
            Object.assign({}, targets[0], { token: delivery }),
        ];
        let snippet = `CONTENTFUL_CDA_TOKEN=${JSON.stringify(delivery)}`;
        // Contentful creates/deletes the Delivery and linked Preview key as a pair.
        // Connectivity is checked later through the saved native service credentials.
        const preview = managementRead("key", () =>
            secret(
                get(
                    region.management,
                    `${base}/preview_api_keys/${encodeURIComponent(key.preview_api_key.sys.id)}`,
                    flow.token
                ).accessToken
            )
        );
        credentials.push(Object.assign({}, targets[1], { token: preview }));
        snippet += `\nCONTENTFUL_PREVIEW_TOKEN=${JSON.stringify(preview)}`;
        try {
            preferences.writePreferences(site, values);
        } catch (error) {
            throw Object.assign(error, { code: "save_failed" });
        }
        session.privacy[SESSION_KEY] = null;
        // Intentional, explicit administrator-only secret export; no general view model contains keys.
        send(200, { snippet, credentials });
    } catch (error) {
        // Only our fixed codes may select translated UI messages; never expose provider exception text.
        const code = Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, error.code) ? error.code : undefined;
        if (code === "management_unauthorized") {
            session.privacy[SESSION_KEY] = null;
        }
        diagnostics.log("warn", "setup.failed", { errorType: diagnostics.errorType(error), code });
        send(400, {
            code,
            error: Resource.msg(code ? ERROR_MESSAGES[code] : "setup.error", "contentfulManagement", null),
        });
    }
}
export = { execute };
