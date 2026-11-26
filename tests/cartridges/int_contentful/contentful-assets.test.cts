import type { ProviderResult, ServiceCall, ServiceCallbacks } from "../../helpers/scenarios.cjs";
interface ModuleFiles {
    "site_cartridges/int_contentful/cartridge/scripts/services/cdaService.js": typeof import("site-cartridge/services/cdaService");
    "bm_cartridges/bm_contentful/cartridge/scripts/site.js": typeof import("cartridge/site");
    "bm_cartridges/bm_contentful/cartridge/scripts/picker.js": typeof import("cartridge/picker");
}
type AssetPage = ReturnType<
    ModuleFiles["site_cartridges/int_contentful/cartridge/scripts/services/cdaService.js"]["searchContentAssets"]
> & { error?: string; code?: string };
interface CapturedResponse {
    body: string;
    expires: number | null;
    status?: number;
    type?: string;
    allow?: string;
    data: AssetPage;
}
import { fixtureRequire } from "../../helpers/environment.cjs";
const { parameters: httpParameters } = fixtureRequire("./helpers/http-parameters.cjs");
const localization = fixtureRequire("./helpers/localization.cjs");
import { test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import vm = require("node:vm");
import { XMLParser } from "fast-xml-parser";
const { cartridgesRoot: base } = fixtureRequire("./helpers/package.cjs");
/** Read distributable cartridge sources relative to the package root. */
const source = (file: string) => fs.readFileSync(path.join(base, file), "utf8");
const siteBase = "site_cartridges/int_contentful/cartridge/scripts/";
const bmBase = "bm_cartridges/bm_contentful/cartridge/";
/** Build a raw image asset including private fields that must be omitted from browser summaries. */
const image = (id = "photo", overrides = {}) => ({
    sys: { id },
    fields: {
        title: "Summer",
        description: "Beach",
        privateField: "private-value",
        file: {
            url: "//images.ctfassets.net/space/asset/hash/beach.jpg",
            contentType: "image/jpeg",
            fileName: "beach.jpg",
            details: { image: { width: 800, height: 600 } },
            ...overrides,
        },
    },
});
/**
 * Join the real service, endpoint and standalone pipelet with mocked selected-site/CSRF APIs.
 * Capture governed requests and logs; invalid mappings and Preview settings prove asset independence.
 */
function harness(
    responder: (call: ServiceCall) => ProviderResult = () => ({ ok: true, object: { items: [image()], total: 1 } }),
    translations = {},
) {
    const calls: ServiceCall[] = [],
        logs: unknown[][] = [];
    const serviceIds: unknown[] = [];
    const prefs: Record<string, string> = {
        contentfulSpaceId: "space",
        contentfulCdaToken: "delivery-key",
        contentfulPreviewToken: "preview-key",
        contentfulContentMappings: "invalid JSON",
    };
    const site = { getID: () => "merchant", getPreferences: () => ({ getCustom: () => prefs }) };
    let csrf = true,
        currentSite: { getID(): string } = site;
    const diagnostics = { log: (...args: unknown[]) => logs.push(args), errorType: () => "Error" };
    const imports: Record<string, unknown> = {
        "./credentials": {
            id: () => "contentful.merchant.delivery",
            get: () => ({ getPassword: () => prefs.contentfulCdaToken }),
        },
        "int_contentful/cartridge/scripts/uiResources": localization.uiResources(
            "en_US",
            localization.resource(translations),
        ),
        "../../../scripts/localization": localization.initializer(),
        "dw/system/Site": { getCurrent: () => currentSite, getAllSites: () => ({ toArray: () => [site] }) },
        "dw/web/CSRFProtection": { validateRequest: () => csrf },
        "../mappings": {
            parseMappings: () => {
                throw new Error("Asset search must not parse mappings");
            },
        },
        "../diagnostics": diagnostics,
        "int_contentful/cartridge/scripts/diagnostics": diagnostics,
        "dw/svc/LocalServiceRegistry": {
            createService: (id: unknown, callbacks: ServiceCallbacks) => {
                serviceIds.push(id);
                return {
                    setCredentialID() {},
                    call: (config: unknown) => {
                        const call: ServiceCall = {
                            url: new URL("https://placeholder.invalid"),
                            method: "",
                            headers: {},
                        };
                        callbacks.createRequest(
                            {
                                setURL: (url: string | URL) => {
                                    call.url = new URL(url);
                                },
                                setRequestMethod: (method: string) => {
                                    call.method = method;
                                },
                                setAuthentication() {},
                                addHeader: (name: string, value: string) => {
                                    call.headers[name] = value;
                                },
                            },
                            config,
                        );
                        calls.push(call);
                        return responder(call);
                    },
                };
            },
        },
    };
    /** Execute a CommonJS cartridge helper with explicit B2C mocks and reject unexpected imports. */
    function load<K extends keyof ModuleFiles>(file: K): ModuleFiles[K] {
        const module = { exports: {} };
        vm.runInNewContext(source(file), {
            module,
            exports: module.exports,
            require: (name: string) => {
                assert.ok(name in imports, `Unexpected import ${name}`);
                return imports[name];
            },
        });
        return module.exports as ModuleFiles[K];
    }
    const service = load(`${siteBase}services/cdaService.js`);
    imports["int_contentful/cartridge/scripts/services/cdaService"] = service;
    imports["./site"] = load(`${bmBase}scripts/site.js`);
    const picker = load(`${bmBase}scripts/picker.js`);
    imports["bm_contentful/cartridge/scripts/picker"] = picker;
    return {
        calls,
        logs,
        serviceIds,
        prefs,
        service,
        site,
        /** Control browser-session token validation for the next endpoint request. */
        setCsrf: (value: boolean) => {
            csrf = value;
        },
        /** Change the platform-selected site without trusting a request-supplied site identifier. */
        setSite: (value: { getID(): string }) => {
            currentSite = value;
        },
        /**
         * Execute the standalone Assets adapter without CommonJS globals, capturing status/JSON.
         * Assert secure pipeline start/stop completion and reject prohibited response headers.
         */
        request(parameters = {}, method = "POST", resource = "Assets") {
            const output: CapturedResponse = {
                body: "",
                expires: null,
                data: { items: [], hasMore: false, nextOffset: null },
            };
            const request = {
                httpMethod: method,
                httpParameterMap: httpParameters(parameters),
            };
            const response = {
                setContentType: (type: string) => {
                    output.type = type;
                },
                setExpires: (value: null) => {
                    output.expires = value;
                },
                setStatus: (status: number) => {
                    output.status = status;
                },
                getWriter: () => ({
                    print: (value: string) => {
                        output.body += value;
                    },
                }),
                setHttpHeader: (name: string, value: string) => {
                    assert.equal(name, "Allow");
                    output.allow = value;
                },
            };
            const pipeline = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" }).parse(
                source(`${bmBase}pipelines/ContentfulPicker.xml`),
            ).pipeline;
            const branch = pipeline.branch.find((branch: { [x: string]: string }) => branch["@basename"] === resource);
            assert.equal(branch.segment.node[0]["start-node"]["@secure"], "true");
            assert.ok(
                Object.hasOwn(branch.segment.node.at(-1), "stop-node"),
                "Direct JSON endpoints must terminate with stop-node",
            );
            const context = { require: (name: string | number) => imports[name], request, response, PIPELET_NEXT: 1 };
            vm.runInNewContext(`${source(`${bmBase}scripts/contentful/Picker${resource}.js`)}\nexecute();`, context);
            output.data = JSON.parse(output.body);
            return output;
        },
    };
}

test("published assets use a separate governed Delivery collection without mappings", () => {
    const h = harness();
    const output = h.request();
    assert.equal(output.status, 200);
    assert.equal(output.expires, 0);
    assert.deepEqual(output.data, {
        items: [
            {
                id: "photo",
                label: "Summer",
                description: "Beach",
                contentType: "image/jpeg",
                url: "//images.ctfassets.net/space/asset/hash/beach.jpg",
                fileName: "beach.jpg",
                width: 800,
                height: 600,
            },
        ],
        hasMore: false,
        nextOffset: null,
    });
    assert.deepEqual(h.serviceIds, ["contentful.cda.api"]);
    const call = h.calls[0];
    assert.equal(call.url.hostname, "cdn.contentful.com");
    assert.equal(call.url.pathname, "/spaces/space/environments/master/assets");
    assert.equal(call.headers.Authorization, "Bearer delivery-key");
    assert.equal(call.url.searchParams.get("mimetype_group"), "image");
    assert.equal(call.url.searchParams.get("order"), "-sys.updatedAt,sys.id");
    assert.equal(call.url.searchParams.get("limit"), "24");
    assert.equal(call.url.searchParams.has("include"), false);
    assert.equal(JSON.stringify(h.logs).includes("Beach"), false);
    assert.equal(output.body.includes("private-value"), false);
});

test("asset search paginates actual upstream items and bounds malformed inputs", () => {
    const h = harness(() => ({
        ok: true,
        object: { items: Array.from({ length: 24 }, (_, i) => image(`image${i}`)), total: 60 },
    }));
    const output = h.request({ q: "summer beach", offset: 24 });
    assert.equal(output.data.nextOffset, 48);
    assert.equal(output.data.hasMore, true);
    assert.equal(h.calls[0].url.searchParams.get("query"), "summer beach");
    assert.equal(h.calls[0].url.searchParams.get("skip"), "24");
    assert.equal(h.calls.length, 1);
});

for (const { name, params } of [
    { name: "one-character query", params: { q: "a" } },
    { name: "punctuation query", params: { q: "!" } },
]) {
    test(`asset search ignores ${name} without fetching`, () => {
        const h = harness();
        assert.equal(h.request(params).data.items.length, 0);
        assert.equal(h.calls.length, 0);
    });
}

for (const { name, params } of [
    { name: "negative offset", params: { offset: -1 } },
    { name: "excessive offset", params: { offset: 10001 } },
    { name: "fractional offset", params: { offset: "1.5" } },
    { name: "ID with query", params: { assetId: "photo", q: "beach" } },
]) {
    test(`asset search rejects ${name}`, () => {
        const h = harness();
        assert.equal(h.request(params).status, 400);
        assert.equal(h.calls.length, 0);
    });
}

test("saved asset hydration is exact and does not fall back", () => {
    const h = harness(() => ({ ok: true, object: { items: [], total: 0 } }));
    assert.deepEqual(h.request({ assetId: "photo" }).data.items, []);
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].url.searchParams.get("sys.id"), "photo");
    assert.equal(h.calls[0].url.searchParams.get("limit"), "1");
});

test("assets without usable files are omitted from picker summaries", () => {
    const unavailable = [
        image("unprocessed", { url: undefined }),
        image("empty", { url: "" }),
        { sys: { id: "missing" }, fields: {} },
    ];
    const h = harness(() => ({ ok: true, object: { items: [...unavailable, image()], total: 4 } }));
    assert.deepEqual(
        h.request().data.items.map((item: { id: string }) => item.id),
        ["photo"],
    );
});

test("asset failures remain errors and fixed diagnostics exclude upstream content", () => {
    const h = harness(() => {
        throw new Error("private upstream token=secret");
    });
    const output = h.request({ assetId: "photo" });
    assert.equal(output.status, 502);
    assert.equal(output.body.includes("private upstream"), false);
    assert.equal(JSON.stringify(h.logs).includes("private upstream"), false);
    assert.equal(h.calls.length, 1);
});

test("asset endpoint requires POST, CSRF and a merchant site before any service call", () => {
    const h = harness();
    assert.equal(h.request({}, "GET").status, 405);
    h.setCsrf(false);
    const forbidden = h.request();
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.data.code, "csrf_invalid");
    h.setCsrf(true);
    h.setSite({ getID: () => "BusinessManager" });
    assert.equal(h.request().status, 400);
    assert.equal(h.calls.length, 0);
});

test("asset summaries preserve MIME and optional file metadata", () => {
    const h = harness(() => ({
        ok: true,
        object: {
            items: [
                image("large", { contentType: "image/svg+xml", details: { size: 104857601 } }),
                image("absent", { details: undefined }),
                image("dimensions"),
                image("zero", { details: { size: 0 } }),
            ],
            total: 4,
        },
    }));
    const items = h.request().data.items;
    assert.equal(items[0].contentType, "image/svg+xml");
    assert.equal(items[0].fileSize, 104857601);
    assert.equal(Object.hasOwn(items[1], "fileSize"), false);
    assert.equal(Object.hasOwn(items[2], "fileSize"), false);
    assert.equal(items[2].width, 800);
    assert.equal(items[2].height, 600);
    assert.equal(items[3].fileSize, 0);
});

test("asset summaries preserve provider URLs, Unicode filenames, queries, fragments and ports", () => {
    const urls = [
        "//images.eu.ctfassets.net/space/image.jpg",
        "https://images.secure.ctfassets.net/space/image.jpg?token=signed&policy=value#image",
        "https://media.example:8443/image.jpg?size=small#preview",
        "http://media.example/image.jpg",
        "https://images.ctfassets.net/space/été's(1).jpg",
    ];
    const h = harness(() => ({
        ok: true,
        object: { items: urls.map((url, i) => image(`image${i}`, { url })), total: urls.length },
    }));
    assert.deepEqual(
        h.request().data.items.map((item: { url: string }) => item.url),
        urls,
    );
});

test("asset search and saved selection use a custom configured Delivery host", () => {
    const h = harness();
    h.prefs.contentfulHost = "assets-api.example.test";
    assert.equal(h.request({ query: "beach" }).status, 200);
    assert.equal(h.request({ assetId: "photo" }).status, 200);
    assert.equal(h.calls.length, 2);
    assert.ok(h.calls.every(({ url }) => url.hostname === "assets-api.example.test"));
});

/** Create a native video Asset with no image dimensions or generated video metadata. */
function video(id = "movie", overrides = {}) {
    const asset = image(id, {
        url: "//videos.ctfassets.net/space/asset/hash/movie.mp4",
        contentType: "video/mp4",
        fileName: "movie.mp4",
        details: { size: 1024 },
        ...overrides,
    });
    asset.fields.title = "Summer film";
    return asset;
}

test("published video browsing uses the governed Delivery video filter and original media metadata", () => {
    const h = harness(() => ({ ok: true, object: { items: [video()], total: 1 } }));
    const output = h.request({}, "POST", "Videos");
    assert.equal(output.status, 200);
    assert.equal(output.expires, 0);
    assert.deepEqual(output.data, {
        items: [
            {
                id: "movie",
                label: "Summer film",
                description: "Beach",
                contentType: "video/mp4",
                url: "//videos.ctfassets.net/space/asset/hash/movie.mp4",
                fileName: "movie.mp4",
                fileSize: 1024,
            },
        ],
        hasMore: false,
        nextOffset: null,
    });
    assert.equal(h.calls[0].url.searchParams.get("mimetype_group"), "video");
    assert.equal(h.calls[0].url.searchParams.get("limit"), "24");
    assert.equal(h.calls[0].headers.Authorization, "Bearer delivery-key");
    assert.equal(h.calls[0].url.hostname, "cdn.contentful.com");
    assert.equal(output.body.includes("private-value"), false);
    assert.equal(JSON.stringify(h.logs).includes("Summer film"), false);
});

test("video selection hydrates exact IDs and preserves configured origins", () => {
    const urls = [
        "//videos.eu.ctfassets.net/movie.webm",
        "https://media.example:8443/movie.mp4?token=signed#preview",
        "http://media.example/movie.ogv",
    ];
    const h = harness((call: { url: URL }) => ({
        ok: true,
        object: call.url.searchParams.has("sys.id")
            ? { items: [], total: 0 }
            : {
                  items: urls.map((url, i) => video(`video${i}`, { url })),
                  total: urls.length,
              },
    }));
    h.prefs.contentfulHost = "media-api.example";
    assert.deepEqual(
        h.request({}, "POST", "Videos").data.items.map((item: { url: string }) => item.url),
        urls,
    );
    assert.equal(h.calls[0].url.hostname, "media-api.example");
    assert.deepEqual(h.request({ assetId: "missing" }, "POST", "Videos").data.items, []);
    assert.equal(h.calls[1].url.searchParams.get("sys.id"), "missing");
    assert.equal(h.calls[1].url.searchParams.get("limit"), "1");
});

test("video pagination, input validation and access gates retain the image endpoint contracts", () => {
    const h = harness(() => ({
        ok: true,
        object: { items: Array.from({ length: 24 }, (_, i) => video(`video${i}`)), total: 60 },
    }));
    const output = h.request({ q: "summer", offset: 24 }, "POST", "Videos");
    assert.equal(output.data.nextOffset, 48);
    assert.equal(output.data.hasMore, true);
    assert.equal(h.calls[0].url.searchParams.get("query"), "summer");
    assert.equal(h.request({ q: "a" }, "POST", "Videos").data.items.length, 0);

    assert.equal(h.request({}, "GET", "Videos").status, 405);
    h.setCsrf(false);
    assert.equal(h.request({}, "POST", "Videos").data.code, "csrf_invalid");
    h.setCsrf(true);
    h.setSite({ getID: () => "Sites-Site" });
    assert.equal(h.request({}, "POST", "Videos").status, 400);
    assert.equal(h.calls.length, 1);
});

for (const { name, parameters } of [
    { name: "ID with query", parameters: { assetId: "movie", q: "summer" } },
    { name: "excessive offset", parameters: { offset: 10001 } },
]) {
    test(`video endpoint rejects ${name} before fetching`, () => {
        const h = harness();
        assert.equal(h.request(parameters, "POST", "Videos").status, 400);
        assert.equal(h.calls.length, 0);
    });
}

test("video upstream errors retain fixed responses and safe diagnostic metadata", () => {
    const h = harness(() => {
        throw new Error("private video token=secret");
    });
    const output = h.request({}, "POST", "Videos");
    assert.equal(output.status, 502);
    assert.match(output.data.error!, /videos could not be loaded/);
    assert.equal(output.body.includes("private video"), false);
    assert.equal(JSON.stringify(h.logs).includes("private video"), false);
});

for (const { kind, endpoint, build, expectedContentType } of [
    { kind: "image", endpoint: "Assets", build: image, expectedContentType: "image/jpeg" },
    { kind: "video", endpoint: "Videos", build: video, expectedContentType: "video/mp4" },
]) {
    test(`localized ${kind} endpoint message preserves MIME query, metadata and saved ID`, () => {
        const h = harness(() => ({ ok: true, object: { items: [build("selected")], total: 1 } }), {
            contentfulPicker: { [`api.${kind}Input`]: "Ungültige Auswahl [.*+?^${}()|]" },
        });
        const invalid = h.request({ offset: -1 }, "POST", endpoint);
        assert.equal(invalid.data.error, "Ungültige Auswahl [.*+?^${}()|]");
        assert.equal(h.calls.length, 0);
        const valid = h.request({ assetId: "selected" }, "POST", endpoint);
        assert.equal(valid.status, 200);
        assert.equal(h.calls[0].url.searchParams.get("mimetype_group"), kind);
        assert.equal(h.calls[0].url.searchParams.get("sys.id"), "selected");
        assert.equal(valid.data.items[0].id, "selected");
        assert.equal(valid.data.items[0].contentType, expectedContentType);
    });
}

for (const endpoint of ["Assets", "Videos"]) {
    test(`${endpoint} requests preserve opaque saved IDs and unrestricted search lengths`, () => {
        const id = "asset.release/1?include=3";
        const h = harness(() => ({ ok: true, object: { items: [image(id)], total: 1 } }));
        assert.equal(h.request({ assetId: id }, "POST", endpoint).status, 200);
        assert.equal(h.calls[0].url.searchParams.get("sys.id"), id);
        assert.equal(h.calls[0].url.searchParams.has("include"), false);
        const query = `summer ${"x".repeat(300)}`;
        assert.equal(h.request({ q: query }, "POST", endpoint).status, 200);
        assert.equal(h.calls[1].url.searchParams.get("query"), query);
    });
}

test("asset summaries preserve identifiers when optional editorial metadata is absent", () => {
    const h = harness(() => ({
        ok: true,
        object: {
            total: 1,
            items: [
                {
                    sys: { id: "untitled" },
                    fields: {
                        file: { contentType: "image/png", url: "//images.ctfassets.net/image.png" },
                    },
                },
            ],
        },
    }));
    const data = h.service.searchContentAssets({ site: h.site as unknown as dw.system.Site, offset: 0 });
    assert.equal(data.items[0].label, "untitled");
    assert.equal(data.items[0].description, "");
    assert.equal(data.items[0].fileSize, undefined);
});
