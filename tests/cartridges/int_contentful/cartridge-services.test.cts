import { test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import { repositoryRoot, fixtureRequire } from "../../helpers/environment.cjs";
import { loadModule, type CartridgeFiles } from "../../helpers/deployed-module.cjs";
import { mockSite } from "../../helpers/typed-cartridge.cjs";
import type { ProviderResult, ServiceCallbacks } from "../../helpers/scenarios.cjs";
const localization = fixtureRequire("./helpers/localization.cjs");
const root = path.join(repositoryRoot, "dist/package");
const cart = "cartridges/site_cartridges/int_contentful/cartridge/";
const bmCart = "cartridges/bm_cartridges/bm_contentful/cartridge/";
const diagnosticEvents: { level: string; details: string[] }[] = [];
const quietLogger = Object.fromEntries(
    ["error", "warn", "info", "debug"].map((level) => [
        level,
        (_format: string, ...details: string[]) => diagnosticEvents.push({ level, details }),
    ]),
);
function load<K extends keyof CartridgeFiles>(
    file: K,
    globals: Record<string, unknown> = {},
    mocks: Record<string, unknown> = {},
): CartridgeFiles[K] {
    const defaults = {
        "dw/system/Logger": { getLogger: () => quietLogger },
        "dw/system/Site": { getCurrent: () => ({ getID: () => "TestSite" }) },
    };
    const diagnostics = loadModule(`${cart}scripts/diagnostics.js`, {}, defaults);
    return loadModule(file, globals, {
        ...defaults,
        "../diagnostics": diagnostics,
        "./credentials": { get: () => null, id: () => "contentful.TestSite.delivery" },
        "int_contentful/cartridge/scripts/diagnostics": diagnostics,
        "../uiResources": localization.uiResources("en_US", mocks["dw/web/Resource"] || localization.resource()),
        ...mocks,
    });
}
function service(
    responder: (url: URL) => ProviderResult,
    mappingConfig?: string,
    limitPreferences: Record<string, unknown> = {},
    credentialPasswords: Record<string, { delivery: string; preview: string } | null> = {},
) {
    const calls: string[] = [];
    const bindings: string[] = [];
    const headers: Record<string, string>[] = [];
    const credentialReads: { site: string; kind: "preview" | "delivery" }[] = [];
    const authentication: string[] = [];
    const prefs: Record<string, unknown> = {
        contentfulSpaceId: "space",
        contentfulCdaToken: "secret",
        contentfulContentMappings: mappingConfig,
        ...limitPreferences,
    };
    const api = load(
        `${cart}scripts/services/cdaService.js`,
        {},
        {
            "./credentials": {
                id: (site: { getID(): string }, kind: "preview" | "delivery") => `contentful.${site.getID()}.${kind}`,
                get: (site: { getID(): string }, kind: "preview" | "delivery") => {
                    credentialReads.push({ site: site.getID(), kind });
                    const passwords = credentialPasswords[site.getID()];
                    if (passwords === null) {
                        return null;
                    }
                    return {
                        getPassword: () =>
                            passwords
                                ? passwords[kind]
                                : prefs[kind === "preview" ? "contentfulPreviewToken" : "contentfulCdaToken"],
                    };
                },
            },
            "dw/system/Site": {
                getCurrent: () => ({ getID: () => "TestSite", getPreferences: () => ({ getCustom: () => prefs }) }),
            },
            "dw/svc/LocalServiceRegistry": {
                createService(id: string, callbacks: ServiceCallbacks) {
                    return {
                        setCredentialID: (id: string) => bindings.push(id),
                        call(config: unknown) {
                            let url = "";
                            const sent: Record<string, string> = {};
                            headers.push(sent);
                            callbacks.createRequest(
                                {
                                    setURL(v: string) {
                                        url = v;
                                    },
                                    setRequestMethod() {},
                                    setAuthentication: (value: string) => authentication.push(value),
                                    addHeader: (name: string, value: string) => {
                                        sent[name] = value;
                                    },
                                },
                                config,
                            );
                            calls.push(url);
                            return responder(new URL(url));
                        },
                    };
                },
            },
        },
    );
    return { api, calls, authentication, bindings, headers, credentialReads };
}

test("Delivery calls disable framework authentication when supplying a Bearer token", () => {
    const h = service(() => ({ ok: true, object: { items: [] } }));
    h.api.fetchContentTypes();
    assert.deepEqual(h.authentication, ["NONE"]);
});

test("B2C Commerce health configuration always uses Delivery and ignores retired preview controls", () => {
    const { api, calls } = service(() => ({ ok: true, object: { items: [] } }), undefined, {
        contentfulEnvironment: "production",
        contentfulHost: "delivery.example.test",
        contentfulPreviewHost: "preview.example.test",
        contentfulPreviewToken: "preview-secret",
        contentfulPreviewMode: true,
    });
    assert.equal(api.getConfig().host, "delivery.example.test");
    assert.equal(api.getConfig().token, "secret");
    // @ts-expect-error Deliberately exercise an unsupported legacy caller at runtime.
    assert.equal(api.getConfig({ preview: true }).host, "delivery.example.test");
    api.fetchContentTypes();
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0]).host, "delivery.example.test");
    assert.equal(new URL(calls[0]).pathname, "/spaces/space/environments/production/content_types");
    const missing = service(
        () => {
            throw new Error("No request expected");
        },
        undefined,
        {
            contentfulCdaToken: "",
            contentfulPreviewToken: "preview-secret",
        },
    );
    assert.equal(missing.api.getConfig().token, "");
});

test("explicit BM Preview probes use their own configured credentials and preserve Delivery defaults", () => {
    const { api, calls } = service(() => ({ ok: true, object: { items: [] } }), undefined, {
        contentfulHost: "cdn.eu.contentful.com",
        contentfulPreviewToken: "preview-secret",
    });
    assert.equal(api.getPreviewConfig().host, "preview.eu.contentful.com");
    assert.equal(api.getPreviewConfig().token, "preview-secret");
    api.fetchPreviewContentTypes();
    assert.equal(new URL(calls[0]).host, "preview.eu.contentful.com");
    assert.equal(api.getConfig().host, "cdn.eu.contentful.com");
    assert.equal(api.getConfig().token, "secret");
    const missing = service(() => {
        throw new Error("No request expected");
    });
    assert.equal(missing.api.getPreviewConfig().token, "");
});

function healthFixture(
    respond: () => ProviderResult = () => ({
        ok: true,
        object: { total: 1, items: [{ sys: { id: "article" } }] },
    }),
    configuration = { spaceId: "space", token: "server-only-token" },
) {
    let calls = 0;
    const resources: { key: string; name: string }[] = [];
    const events: unknown[][] = [];
    const bundle = Object.fromEntries(
        fs
            .readFileSync(path.join(root, `${cart}templates/resources/contentfulHealth.properties`), "utf8")
            .trim()
            .split("\n")
            .map((line) => {
                const separator = line.indexOf("=");
                return [line.slice(0, separator), line.slice(separator + 1)];
            }),
    );
    class Status {
        static OK = 0;
        static ERROR = 1;
        details = new Map<string, unknown>();
        constructor(
            public status: number,
            public code: string,
        ) {}
        getDetail(key: string) {
            return this.details.get(key);
        }
        addDetail(key: string, value: unknown) {
            this.details.set(key, value);
        }
    }
    const hook = load(
        `${cart}scripts/hooks/checkConnectionHealth.js`,
        {},
        {
            "dw/system/Status": Status,
            "dw/web/Resource": {
                msg(key: string, name: string, fallback: string) {
                    resources.push({ key, name });
                    return localization.resource().msg(key, name, fallback);
                },
            },
            "int_contentful/cartridge/scripts/services/cdaService": {
                getConfig: () => configuration,
                fetchContentTypes() {
                    calls++;
                    return respond();
                },
            },
            "../diagnostics": { log: (...args: unknown[]) => events.push(args), errorType: () => "Error" },
        },
    );
    return { hook, calls: () => calls, resources, bundle, events };
}

for (const { name, response } of [
    {
        name: "published content types",
        response: () => ({ ok: true, object: { total: 1, items: [{ sys: { id: "article" } }] } }),
    },
    { name: "empty content types", response: () => ({ ok: true, object: { total: 0, items: [] } }) },
]) {
    test(`Commerce App health hook reports healthy for ${name}`, () => {
        const h = healthFixture(response);
        const result = h.hook.checkConnectionHealth();
        assert.equal(result.status, 0);
        assert.equal(result.code, "HEALTHY");
        assert.ok(result.getDetail("message"));
        assert.equal(result.getDetail("remediation"), undefined);
        assert.ok(
            h.resources.every(({ key, name }) => name.startsWith("contentfulHealth_") && Object.hasOwn(h.bundle, key)),
        );
    });
}

for (const { httpStatus, expectedCode } of [
    { httpStatus: 401, expectedCode: "DEGRADED" },
    { httpStatus: 403, expectedCode: "DEGRADED" },
    { httpStatus: 429, expectedCode: "DEGRADED" },
    { httpStatus: 500, expectedCode: "UNHEALTHY" },
]) {
    test(`Commerce App health hook reports ${expectedCode} for HTTP ${httpStatus}`, () => {
        const h = healthFixture(() => ({ ok: false, error: httpStatus }));
        const result = h.hook.checkConnectionHealth();
        assert.equal(result.status, 1);
        assert.equal(result.code, expectedCode);
        assert.ok(result.getDetail("message"));
        assert.ok(result.getDetail("remediation"));
        assert.ok(
            h.resources.every(({ key, name }) => name.startsWith("contentfulHealth_") && Object.hasOwn(h.bundle, key)),
        );
        assert.ok(
            h.events.some(
                (event) =>
                    event[1] === "health.result" && (event[2] as { httpStatus?: number }).httpStatus === httpStatus,
            ),
        );
        assert.equal(JSON.stringify(h.events).includes("server-only-token"), false);
    });
}

for (const { name, response } of [{ name: "malformed response", response: () => ({ ok: true, object: {} }) }]) {
    test(`Commerce App health hook reports unhealthy for ${name}`, () => {
        const h = healthFixture(response);
        assert.equal(h.hook.checkConnectionHealth().code, "UNHEALTHY");
    });
}

test("Commerce App health hook suppresses upstream exception credentials", () => {
    const h = healthFixture(() => {
        throw new Error("Upstream error with secret: server-only-token");
    });
    const result = h.hook.checkConnectionHealth();
    assert.equal(result.code, "UNHEALTHY");
    assert.equal(JSON.stringify(result).includes("server-only-token"), false);
    assert.equal(JSON.stringify(h.events).includes("server-only-token"), false);
});

test("Commerce App health hook stops before fetching when unconfigured", () => {
    const h = healthFixture(undefined, { spaceId: "", token: "" });
    assert.equal(h.hook.checkConnectionHealth().code, "UNHEALTHY");
    assert.equal(h.calls(), 0);
});

test("health hook registration matches the CAP domain", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "commerce-app.json"), "utf8"));
    const cartridgeRoot = path.join(root, "cartridges/site_cartridges/int_contentful");
    const pkg = JSON.parse(fs.readFileSync(path.join(cartridgeRoot, "package.json"), "utf8"));
    const hooksFile = path.join(cartridgeRoot, pkg.hooks);
    const registration = JSON.parse(fs.readFileSync(hooksFile, "utf8")).hooks;
    assert.equal(registration.length, 1);
    assert.equal(registration[0].name, `sfcc.app.${manifest.domain}.checkConnectionHealth`);
});

test("connectivity check requests content types without entry filters or parsing mappings", () => {
    const { api, calls } = service(() => ({ ok: true, object: { total: 0, items: [] } }), "malformed mapping JSON");
    assert.equal(api.fetchContentTypes().ok, true);
    assert.equal(calls.length, 1);
    const url = new URL(calls[0]);
    assert.equal(url.pathname, "/spaces/space/environments/master/content_types");
    assert.equal(url.searchParams.get("limit"), "1");
    assert.equal(url.searchParams.has("content_type"), false);
    assert.equal(url.searchParams.has("fields.slug"), false);
    assert.equal(url.searchParams.has("include"), false);
});

test("CAP separates BM editor assets and resolves server dependencies without a BM site-cartridge assignment", () => {
    const bmRoot = path.join(root, "cartridges/bm_cartridges/bm_contentful");
    assert.equal(JSON.parse(fs.readFileSync(path.join(bmRoot, "package.json"), "utf8")).name, "bm_contentful");
    assert.equal(fs.existsSync(path.join(root, `${cart}experience/editors/contentful/entryPicker.json`)), false);
    assert.ok(fs.existsSync(path.join(root, `${cart}experience/components/Content/contentfulContent.json`)));
    const definition = JSON.parse(
        fs.readFileSync(path.join(root, `${bmCart}experience/editors/contentful/entryPicker.json`), "utf8"),
    );
    assert.deepEqual(
        definition.resources.scripts.filter(
            (resource: string) => !fs.existsSync(path.join(root, `${bmCart}static/default${resource}`)),
        ),
        [],
    );
    const init = load(
        `${bmCart}experience/editors/contentful/entryPicker.js`,
        {},
        {
            "dw/web/URLUtils": { https: () => ({ toString: () => "https://bm.example/ContentfulPicker-Search" }) },
            "dw/web/CSRFProtection": { getTokenName: () => "csrf", generateToken: () => "session-token" },
            "int_contentful/cartridge/scripts/uiResources": localization.uiResources(),
            "../../../scripts/localization": localization.initializer(),
        },
    );
    const configuration: Record<string, unknown> = {};
    init.init({
        configuration: {
            put: (key: string, value: unknown) => {
                configuration[key] = value;
            },
        },
    } as unknown as dw.experience.CustomEditor);
    assert.equal(configuration.error, undefined);
    assert.equal(configuration.searchUrl, "https://bm.example/ContentfulPicker-Search");
    assert.equal(configuration.entries, undefined);
});

test("B2C Commerce diagnostics preserve service status, safe status without leaking upstream error messages", () => {
    diagnosticEvents.length = 0;
    const { api } = service(() => ({ ok: false, error: 429, status: "ERROR", errorMessage: "Bearer secret" }));
    assert.throws(() => api.searchContentEntries({ query: "sale offer" }).items);
    const event = diagnosticEvents.find((item) => item.details[0] === "service.result");
    assert.equal(event!.level, "error");
    const metadata = JSON.parse(event!.details[1]);
    assert.equal(metadata.httpStatus, 429);
    assert.equal(metadata.serviceId, "contentful.cda.api");
    assert.equal(JSON.stringify(diagnosticEvents).includes("secret"), false);
});

for (const { name, site, expectedSiteId } of [
    { name: "absent site", site: null, expectedSiteId: "unknown" },
    { name: "merchant site", site: { getID: () => "A" }, expectedSiteId: "A" },
]) {
    test(`diagnostics log optional metadata with ${name}`, () => {
        const events: unknown[][] = [];
        const api = loadModule(
            `${cart}scripts/diagnostics.js`,
            {},
            {
                "dw/system/Logger": { getLogger: () => ({ info: (...args: unknown[]) => events.push(args) }) },
                "dw/system/Site": { getCurrent: () => site },
            },
        );
        api.log("info", "probe");
        assert.deepEqual(JSON.parse(String(events.at(-1)![2])), { siteId: expectedSiteId });
    });
}

for (const { name, input, expected } of [
    { name: "Error", input: { name: "Error" }, expected: "Error" },
    { name: "SyntaxError", input: { name: "SyntaxError" }, expected: "SyntaxError" },
    { name: "TypeError", input: { name: "TypeError" }, expected: "TypeError" },
    { name: "RangeError", input: { name: "RangeError" }, expected: "RangeError" },
    { name: "TimeoutError", input: { name: "TimeoutError" }, expected: "TimeoutError" },
    { name: "AbortError", input: { name: "AbortError" }, expected: "AbortError" },
    { name: "absent name", input: undefined, expected: "UnknownError" },
    { name: "unsafe name", input: { name: "credential-containing-name" }, expected: "UnknownError" },
]) {
    test(`diagnostics classify ${name} safely`, () => {
        const api = loadModule(
            `${cart}scripts/diagnostics.js`,
            {},
            {
                "dw/system/Logger": { getLogger: () => ({}) },
                "dw/system/Site": { getCurrent: () => null },
            },
        );
        assert.equal(api.errorType(input), expected);
    });
}

test("service callbacks parse provider JSON and redact every bearer token", () => {
    let callbacks: ServiceCallbacks | undefined;
    const { createService } = load(
        `${cart}scripts/services/cdaService.js`,
        {},
        {
            "dw/svc/LocalServiceRegistry": {
                createService: (_id: string, value: ServiceCallbacks) => {
                    callbacks = value;
                    return {};
                },
            },
        },
    );
    createService();
    assert.ok(callbacks);
    const urls: string[] = [];
    const request = {
        setURL: (url: string) => urls.push(url),
        setRequestMethod() {},
        setAuthentication() {},
        addHeader() {},
    };
    callbacks.createRequest(request, {
        spaceId: "space",
        environment: "main",
        host: "cdn.contentful.com",
        token: "private",
    });
    assert.equal(new URL(urls.at(-1)!).searchParams.get("limit"), "1");
    callbacks.createRequest(request, {
        resource: "assets",
        spaceId: "space",
        environment: "main",
        host: "cdn.contentful.com",
        token: "private",
    });
    assert.equal(new URL(urls.at(-1)!).searchParams.get("mimetype_group"), "image");
    assert.deepEqual(JSON.parse(JSON.stringify(callbacks.parseResponse(null, { text: '{"items":[]}' }))), {
        items: [],
    });
    assert.throws(() => callbacks!.parseResponse(null, { text: "invalid" }));
    assert.equal(callbacks.filterLogMessage('Bearer private\r\nBearer second"'), 'Bearer ***\r\nBearer ***"');
});

for (const method of ["searchContentEntries", "searchContentAssets", "searchContentVideoAssets"] as const) {
    test(`${method} uses default browse options`, () => {
        const h = service(() => ({ ok: true, object: { items: [], total: 0 } }));
        assert.equal(h.api[method]().items.length, 0);
    });
}
test("Preview configuration uses the explicit site's connection settings", () => {
    const h = service(() => ({ ok: true, object: { items: [] } }));
    const site = mockSite({
        getID: () => "Other",
        getPreferences: () => ({ getCustom: () => ({ contentfulSpaceId: "other" }) }),
    });
    assert.equal(h.api.getPreviewConfig({ site }).spaceId, "other");
});
for (const row of [
    { name: "Delivery", method: "fetchContentTypes" as const, limit: 7, expected: "7" },
    { name: "Preview", method: "fetchPreviewContentTypes" as const, limit: 9, expected: "9" },
]) {
    test(`${row.name} content-type probes use the supplied limit`, () => {
        const h = service(() => ({ ok: true, object: { items: [] } }));
        h.api[row.method]({ limit: row.limit });
        assert.equal(new URL(h.calls[0]).searchParams.get("limit"), row.expected);
    });
}
test("asset browsing rejects a failed provider request", () => {
    const h = service(() => ({ ok: false, error: 503 }));
    assert.throws(() => h.api.searchContentAssets(), /assets unavailable/);
});

for (const row of [
    {
        name: "site A Delivery",
        site: "A",
        method: "fetchContentTypes" as const,
        id: "contentful.A.delivery",
        header: "Bearer delivery-A",
    },
    {
        name: "site B Delivery",
        site: "B",
        method: "fetchContentTypes" as const,
        id: "contentful.B.delivery",
        header: "Bearer delivery-B",
    },
    {
        name: "site A Preview",
        site: "A",
        method: "fetchPreviewContentTypes" as const,
        id: "contentful.A.preview",
        header: "Bearer preview-A",
    },
    {
        name: "site B Preview",
        site: "B",
        method: "fetchPreviewContentTypes" as const,
        id: "contentful.B.preview",
        header: "Bearer preview-B",
    },
]) {
    function isolated() {
        const h = service(
            () => ({ ok: true, object: { items: [] } }),
            undefined,
            {},
            {
                A: { delivery: "delivery-A", preview: "preview-A" },
                B: { delivery: "delivery-B", preview: "preview-B" },
            },
        );
        const site = mockSite({
            getID: () => row.site,
            getPreferences: () => ({ getCustom: () => ({ contentfulSpaceId: "space" }) }),
        });
        h.api[row.method]({ site });
        return h;
    }
    test(`${row.name} binds the credential on the outbound service`, () => {
        assert.deepEqual(isolated().bindings, [row.id]);
    });
    test(`${row.name} sends that site's token as Bearer authentication`, () => {
        assert.equal(isolated().headers[0].Authorization, row.header);
    });
}
test("Preview configuration reads no Delivery password", () => {
    const h = service(() => ({ ok: true }));
    h.api.getPreviewConfig();
    assert.deepEqual(h.credentialReads, [{ site: "TestSite", kind: "preview" }]);
});
test("a missing native Delivery credential has no token", () => {
    const h = service(() => ({ ok: true }), undefined, {}, { TestSite: null });
    assert.equal(h.api.getConfig().token, "");
});
