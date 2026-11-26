/** Copyright 2026 Salesforce, Inc. Licensed under the Apache License, Version 2.0. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "../../package/storefront-next/src");
const lib = "extensions/contentful/lib/";
const config = {
    spaceId: "space",
    environment: "master",
    previewMode: false,
    host: "cdn.contentful.com",
    locale: "fr",
};
/** Build a Delivery image fixture, allowing tests to replace file metadata independently. */
const image = (id = "asset1", file = {}) => ({
    sys: { id },
    fields: {
        title: "Title",
        description: "Private image description",
        file: {
            url: "//images.ctfassets.net/space/image.jpg",
            contentType: "image/jpeg",
            details: { image: { width: 1200, height: 800 } },
            ...file,
        },
    },
});
/**
 * Execute the real storefront modules with mocked fetch/logger/configuration. Fail unexpected imports so tests cannot silently depend on a live storefront.
 */
function harness({
    fetch = async () => {
        throw new Error("Unexpected network");
    },
    env = {},
    preferences = { contentfulSpaceId: "space", contentfulFetchRetries: 0 },
    locale = "fr",
    mocks = {},
} = {}) {
    const modules = new Map();
    const events = [];
    let preferenceReads = 0;
    const logger = Object.fromEntries(
        ["warn", "error", "info", "debug"].map((level) => [
            level,
            (event, metadata) => events.push({ level, event, metadata }),
        ]),
    );
    /** Transpile and cache an overlay module, resolving its aliases through the fixture's mocks. */
    function load(file) {
        if (modules.has(file)) {
            return modules.get(file);
        }
        const source = fs.readFileSync(path.join(root, file), "utf8");
        const js = ts.transpileModule(source, {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2022,
                jsx: ts.JsxEmit.ReactJSX,
                experimentalDecorators: true,
            },
        }).outputText;
        const exports = {};
        const context = {
            exports,
            module: { exports },
            URL,
            URLSearchParams,
            AbortSignal,
            Date,
            setTimeout: (fn) => fn(),
            fetch,
            process: { env },
            /** Resolve only explicit mocks, React JSX, decorator stubs and local overlay modules. */
            require(id) {
                if (id === "@salesforce/storefront-next-runtime/data-store") {
                    return {
                        getSitePreferencesLazy: async () => {
                            preferenceReads++;
                            return preferences;
                        },
                    };
                }
                if (id in mocks) {
                    return mocks[id];
                }
                if (id === "@salesforce/storefront-next-runtime/site-context") {
                    return { siteContext: "site-context" };
                }
                if (id === "@/lib/utils.server") {
                    return { getSite: (context) => ({ locale: context.locale || locale }) };
                }
                if (id === "@/lib/logger.server") {
                    return { getLogger: () => logger };
                }
                if (id === "react/jsx-runtime") {
                    return require(id);
                }
                if (id.startsWith("@/lib/decorators/")) {
                    return Object.fromEntries(
                        ["Component", "AttributeDefinition", "RegionDefinition"].map((key) => [key, () => () => {}]),
                    );
                }
                let target;
                if (id.startsWith("@/")) {
                    target = id.slice(2);
                } else if (id.startsWith(".")) {
                    target = path.posix.join(path.posix.dirname(file), id);
                } else {
                    throw new Error(`Unexpected import: ${id}`);
                }
                return load(target + (fs.existsSync(path.join(root, `${target}.ts`)) ? ".ts" : ".tsx"));
            },
        };
        vm.runInNewContext(js, context, { filename: file });
        modules.set(file, context.module.exports);
        return context.module.exports;
    }
    return {
        load,
        events,
        get preferenceReads() {
            return preferenceReads;
        },
        diagnostic: (event, metadata, level) => events.push({ event, metadata, level }),
    };
}

test("published asset loading resolves a direct asset with Delivery credentials even when preview is configured", async () => {
    let calls = 0;
    const requests = [];
    const h = harness({
        env: {
            CONTENTFUL_CDA_TOKEN: "delivery-secret",
            CONTENTFUL_PREVIEW_TOKEN: "preview-secret",
        },
        fetch: async (url, options) => {
            calls++;
            requests.push({
                host: url.hostname,
                path: url.pathname,
                locale: url.searchParams.get("locale"),
                authorization: options.headers.Authorization,
            });
            return { ok: true, status: 200, json: async () => image() };
        },
    });
    const api = h.load(`${lib}asset.server.ts`);
    const result = await api.loadContentfulAsset({ assetId: "asset1", context: {} });
    assert.equal(result.url, "//images.ctfassets.net/space/image.jpg");
    assert.equal(result.width, 1200);
    assert.equal(result.height, 800);
    assert.equal(result.alt, "Private image description");
    assert.equal((await api.loadContentfulAsset({ assetId: "asset1", context: {} })).url, result.url);
    assert.equal(calls, 2);
    assert.deepEqual(
        requests,
        Array(2).fill({
            host: "cdn.contentful.com",
            path: "/spaces/space/environments/master/assets/asset1",
            locale: "fr",
            authorization: "Bearer delivery-secret",
        }),
    );
    assert.doesNotMatch(JSON.stringify(h.events), /secret|Private image description|image\.jpg/);
    assert.doesNotMatch(JSON.stringify(result), /secret/);
});

test("asset validation rejects unsafe selectors, non-images and localized field maps", async () => {
    let calls = 0;
    const payload = image();
    const h = harness({
        fetch: async () => {
            calls++;
            return { ok: true, status: 200, json: async () => payload };
        },
    });
    const api = h.load(`${lib}asset.server.ts`);
    assert.equal(
        await api.fetchContentfulAsset(
            { ...config, previewMode: true, host: "preview.contentful.com" },
            "secret",
            "asset1",
        ),
        null,
    );
    assert.equal(calls, 0);
    assert.equal(await api.fetchContentfulAsset({ ...config, locale: "*" }, "secret", "asset1"), null);
});

for (const [caseName, id] of [
    ['""', ""],
    ['"../secret"', "../secret"],
    ['"id?token=x"', "id?token=x"],
    ["{}", {}],
    ['{ assetId: "asset1" }', { assetId: "asset1" }],
    ["4", 4],
]) {
    test(`asset validation rejects unsafe selectors, non-images and localized field maps: ${caseName}`, async () => {
        let calls = 0;
        const payload = image();
        const h = harness({
            fetch: async () => {
                calls++;
                return { ok: true, status: 200, json: async () => payload };
            },
        });
        const api = h.load(`${lib}asset.server.ts`);
        {
            assert.equal(await api.fetchContentfulAsset(config, "secret", id), null);
            assert.equal(await api.loadContentfulAsset({ assetId: id, context: {} }), null);
        }

        assert.equal(
            await api.fetchContentfulAsset(
                { ...config, previewMode: true, host: "preview.contentful.com" },
                "secret",
                "asset1",
            ),
            null,
        );
        assert.equal(calls, 0);
    });
}

for (const [caseName, file] of [
    ['{ contentType: "application/pdf" }', { contentType: "application/pdf" }],
    ['{ url: "" }', { url: "" }],
    ["{ url: null }", { url: null }],
    [
        '{ en: { url: "//images.ctfassets.net/a.jpg" }, url: undefined }',
        { en: { url: "//images.ctfassets.net/a.jpg" }, url: undefined },
    ],
]) {
    test(`asset validation rejects unsafe selectors, non-images and localized field maps: ${caseName}`, async () => {
        let calls = 0;
        let payload = image();
        const h = harness({
            fetch: async () => {
                calls++;
                return { ok: true, status: 200, json: async () => payload };
            },
        });
        const api = h.load(`${lib}asset.server.ts`);
        assert.equal(
            await api.fetchContentfulAsset(
                { ...config, previewMode: true, host: "preview.contentful.com" },
                "secret",
                "asset1",
            ),
            null,
        );
        assert.equal(calls, 0);
        {
            payload = image("asset1", file);
            assert.equal(await api.fetchContentfulAsset(config, "secret", "asset1"), null);
        }
    });
}

for (const [caseName, url] of [
    ['"//images.ctfassets.net/a.jpg"', "//images.ctfassets.net/a.jpg"],
    ['"https://other.example/a.jpg?x=1#image"', "https://other.example/a.jpg?x=1#image"],
    ['"invalid URL"', "invalid URL"],
]) {
    test(`asset validation rejects unsafe selectors, non-images and localized field maps: ${caseName}`, async () => {
        let calls = 0;
        let payload = image();
        const h = harness({
            fetch: async () => {
                calls++;
                return { ok: true, status: 200, json: async () => payload };
            },
        });
        const api = h.load(`${lib}asset.server.ts`);
        assert.equal(
            await api.fetchContentfulAsset(
                { ...config, previewMode: true, host: "preview.contentful.com" },
                "secret",
                "asset1",
            ),
            null,
        );
        assert.equal(calls, 0);
        {
            payload = image("asset1", { url });
            assert.equal((await api.fetchContentfulAsset(config, "secret", "asset1")).url, url);
        }

        assert.equal(await api.fetchContentfulAsset({ ...config, locale: "*" }, "secret", "asset1"), null);
    });
}

for (const [name, unavailable] of [
    ["HTTP 404", async () => ({ ok: false, status: 404 })],
    ["HTTP 410", async () => ({ ok: false, status: 410 })],
    ["HTTP 403", async () => ({ ok: false, status: 403 })],
    [
        "unsupported media",
        async () => ({ ok: true, status: 200, json: async () => image("asset1", { contentType: "application/pdf" }) }),
    ],
]) {
    test(`asset loading never reuses success across a network failure, ${name} and another network failure`, async () => {
        const networkFailure = async () => {
            throw new Error("secret failure");
        };
        const responses = [
            async () => ({ ok: true, status: 200, json: async () => image() }),
            networkFailure,
            unavailable,
            networkFailure,
        ];
        const h = harness({ fetch: async () => responses.shift()() });
        const api = h.load(`${lib}asset.server.ts`);
        const call = () => api.fetchContentfulAsset(config, "secret", "asset1", h.diagnostic);
        assert.ok(await call());
        assert.equal(await call(), null);
        assert.equal(await call(), null);
        assert.equal(await call(), null);
        assert.doesNotMatch(JSON.stringify(h.events), /secret failure|Private image description/);
    });
}

test("asset retries are bounded and later successful responses render normally", async () => {
    let calls = 0;
    const responses = [
        { ok: false, status: 503 },
        { ok: false, status: 503 },
        { ok: true, status: 200, json: async () => image() },
    ];
    const h = harness({
        preferences: { contentfulSpaceId: "space", contentfulFetchRetries: 2 },
        fetch: async () => {
            calls++;
            return responses.shift();
        },
    });
    assert.ok(await h.load(`${lib}asset.server.ts`).fetchContentfulAsset(config, "secret", "asset1", h.diagnostic));
    assert.equal(calls, 3);
    assert.equal(h.events.filter((event) => event.event === "contentful.asset.fetch_attempt_failed").length, 2);
});

test("Page Designer loader reads a nonblank asset ID and missing or cleared IDs skip loading", async () => {
    const calls = [];
    const h = harness({
        mocks: {
            "@/extensions/contentful/lib/load-image.server": {
                loadContentfulImage: (args) => {
                    calls.push(args);
                    return "loaded";
                },
            },
        },
    });
    const loader = h.load("components/contentful-image/loaders.server.ts").loadContentfulImage;
    assert.equal(calls.length, 0);
    assert.equal(
        await loader({ componentData: { data: { contentfulAsset: { assetId: "asset1" } } }, context: {} }),
        "loaded",
    );
    assert.equal(calls[0].assetId, "asset1");
});

for (const [caseName, value] of [
    ["null", null],
    ["undefined", undefined],
    ['"asset1"', "asset1"],
    ["[]", []],
    ["{ assetId: 2 }", { assetId: 2 }],
    ['{ assetId: "" }', { assetId: "" }],
    ['{ assetId: " " }', { assetId: "   " }],
    ['{ other: "asset1" }', { other: "asset1" }],
]) {
    test(`Page Designer image loader rejects invalid contentfulAsset value: ${caseName}`, async () => {
        const calls = [];
        const h = harness({
            mocks: {
                "@/extensions/contentful/lib/load-image.server": {
                    loadContentfulImage: (args) => {
                        calls.push(args);
                        return "loaded";
                    },
                },
            },
        });
        const loader = h.load("components/contentful-image/loaders.server.ts").loadContentfulImage;
        {
            assert.equal(await loader({ componentData: { data: { contentfulAsset: value } }, context: {} }), null);
        }
        assert.deepEqual(calls, []);
    });
}

for (const [caseName, componentData] of [
    ["null", null],
    ["undefined", undefined],
    ["{}", {}],
    ["{ data: null }", { data: null }],
]) {
    test(`Page Designer image loader rejects missing component data: ${caseName}`, async () => {
        const calls = [];
        const h = harness({
            mocks: {
                "@/extensions/contentful/lib/load-image.server": {
                    loadContentfulImage: (args) => {
                        calls.push(args);
                        return "loaded";
                    },
                },
            },
        });
        const loader = h.load("components/contentful-image/loaders.server.ts").loadContentfulImage;
        {
            assert.equal(await loader({ componentData, context: {} }), null);
        }

        assert.equal(calls.length, 0);
        assert.equal(
            await loader({ componentData: { data: { contentfulAsset: { assetId: "asset1" } } }, context: {} }),
            "loaded",
        );
        assert.equal(calls[0].assetId, "asset1");
    });
}

test("responsive image adapter caps widths at 4000 and preserves SVG originals", () => {
    const api = harness().load(`${lib}asset-image.ts`);
    const data = {
        assetId: "asset1",
        url: "//images.ctfassets.net/a.jpg",
        alt: "Alt",
        contentType: "image/jpeg",
        width: 6000,
        height: 4000,
    };
    const sources = api.contentfulImageSources(data);
    assert.equal(sources.src, "//images.ctfassets.net/a.jpg?w=4000");
    assert.match(sources.srcSet, /4000w$/);
    assert.doesNotMatch(sources.srcSet, /6000|token/);
    assert.equal(api.contentfulImageSources({ ...data, width: 200 }).srcSet, "//images.ctfassets.net/a.jpg?w=200 200w");
    assert.equal(api.contentfulImageSources({ ...data, contentType: "image/svg+xml" }).srcSet, undefined);
    assert.equal(api.contentfulImageSources({ ...data, fileSize: 100_000_001 }).srcSet, undefined);
    assert.equal(
        api.contentfulImageSources({ ...data, width: 200, url: "//images.ctfassets.net/a.jpg?q=80&w=100#image" }).src,
        "//images.ctfassets.net/a.jpg?q=80&w=200#image",
    );
    assert.equal(api.contentfulImageSources({ ...data, url: "invalid URL" }).src, "invalid URL");
    assert.equal(api.contentfulImageSources({ ...data, url: "invalid URL" }).srcSet, undefined);
});

for (const [caseName, scheme] of [
    ['"http:"', "http:"],
    ['"https:"', "https:"],
]) {
    test(`responsive image adapter caps widths at 4000 and preserves SVG originals: ${caseName}`, () => {
        const api = harness().load(`${lib}asset-image.ts`);
        const data = {
            assetId: "asset1",
            url: "//images.ctfassets.net/a.jpg",
            alt: "Alt",
            contentType: "image/jpeg",
            width: 6000,
            height: 4000,
        };
        const sources = api.contentfulImageSources(data);
        assert.equal(sources.src, "//images.ctfassets.net/a.jpg?w=4000");
        assert.match(sources.srcSet, /4000w$/);
        assert.doesNotMatch(sources.srcSet, /6000|token/);
        assert.equal(
            api.contentfulImageSources({ ...data, width: 200 }).srcSet,
            "//images.ctfassets.net/a.jpg?w=200 200w",
        );
        assert.equal(api.contentfulImageSources({ ...data, contentType: "image/svg+xml" }).srcSet, undefined);
        assert.equal(api.contentfulImageSources({ ...data, fileSize: 100_000_001 }).srcSet, undefined);
        assert.equal(
            api.contentfulImageSources({ ...data, width: 200, url: "//images.ctfassets.net/a.jpg?q=80&w=100#image" })
                .src,
            "//images.ctfassets.net/a.jpg?q=80&w=200#image",
        );
        {
            const sources = api.contentfulImageSources({
                ...data,
                width: 200,
                url: `${scheme}//images.ctfassets.net/a.jpg?q=80&w=100#image`,
            });
            assert.equal(sources.src, `${scheme}//images.ctfassets.net/a.jpg?q=80&w=200#image`);
            assert.equal(sources.srcSet, `${sources.src} 200w`);
        }

        assert.equal(api.contentfulImageSources({ ...data, url: "invalid URL" }).src, "invalid URL");
        assert.equal(api.contentfulImageSources({ ...data, url: "invalid URL" }).srcSet, undefined);
    });
}

for (const [caseName, url] of [
    ['"https://other.example/a.svg"', "https://other.example/a.svg"],
    ['"//images.ctfassets.net/a.svg"', "//images.ctfassets.net/a.svg"],
    ['"invalid URL"', "invalid URL"],
]) {
    test(`responsive image adapter caps widths at 4000 and preserves SVG originals: ${caseName}`, () => {
        const api = harness().load(`${lib}asset-image.ts`);
        const data = {
            assetId: "asset1",
            url: "//images.ctfassets.net/a.jpg",
            alt: "Alt",
            contentType: "image/jpeg",
            width: 6000,
            height: 4000,
        };
        const sources = api.contentfulImageSources(data);
        assert.equal(sources.src, "//images.ctfassets.net/a.jpg?w=4000");
        assert.match(sources.srcSet, /4000w$/);
        assert.doesNotMatch(sources.srcSet, /6000|token/);
        assert.equal(
            api.contentfulImageSources({ ...data, width: 200 }).srcSet,
            "//images.ctfassets.net/a.jpg?w=200 200w",
        );
        assert.equal(api.contentfulImageSources({ ...data, contentType: "image/svg+xml" }).srcSet, undefined);
        assert.equal(api.contentfulImageSources({ ...data, fileSize: 100_000_001 }).srcSet, undefined);
        assert.equal(
            api.contentfulImageSources({ ...data, width: 200, url: "//images.ctfassets.net/a.jpg?q=80&w=100#image" })
                .src,
            "//images.ctfassets.net/a.jpg?q=80&w=200#image",
        );
        assert.equal(api.contentfulImageSources({ ...data, url: "invalid URL" }).src, "invalid URL");
        assert.equal(api.contentfulImageSources({ ...data, url: "invalid URL" }).srcSet, undefined);
        {
            assert.equal(api.contentfulImageSources({ ...data, url, contentType: "image/svg+xml" }).src, url);
        }
    });
}

test("React component renders responsive dimensions, overrides alt and supports decorative images", () => {
    const component = harness().load("components/contentful-image/index.tsx");
    const data = {
        assetId: "asset1",
        url: "https://images.ctfassets.net/a.jpg",
        alt: "Asset description",
        contentType: "image/jpeg",
        width: 1200,
        height: 800,
    };
    /** Render the real component to static HTML with optional image/accessibility overrides. */
    const render = (props) => renderToStaticMarkup(React.createElement(component.default, { data, ...props }));
    assert.match(render({}), /alt="Asset description"/);
    assert.match(render({}), /width="1200" height="800"/);
    assert.match(render({}), /srcSet=/);
    assert.match(render({ altText: "Override" }), /alt="Override"/);
    assert.match(render({ decorative: true, altText: "Override" }), /alt=""/);
    assert.match(render({ altText: "" }), /alt="Asset description"/);
    assert.match(render({ altText: "   " }), /alt="Asset description"/);
    assert.equal(render({ data: null }), "");
    assert.equal(component.fallback(), null);
    assert.equal(typeof component.loader, "function");
});

test("each asset load requests its locale and adapts the latest response", async () => {
    const locales = [];
    const h = harness({
        fetch: async (url) => {
            locales.push(url.searchParams.get("locale"));
            const payload = image();
            payload.fields.description = `Revision ${locales.length}`;
            return { ok: true, status: 200, json: async () => payload };
        },
    });
    const api = h.load(`${lib}asset.server.ts`);
    assert.equal((await api.fetchContentfulAsset(config, "secret", "asset1")).alt, "Revision 1");
    assert.equal((await api.fetchContentfulAsset({ ...config, locale: "en" }, "secret", "asset1")).alt, "Revision 2");
    assert.equal((await api.fetchContentfulAsset(config, "secret", "asset1")).alt, "Revision 3");
    assert.deepEqual(locales, ["fr", "en", "fr"]);
});

for (const [caseName, contentType] of [
    ['"image/jpg"', "image/jpg"],
    ['"image/tiff"', "image/tiff"],
]) {
    test(`JPG and TIFF assets receive responsive width variants: ${caseName}`, () => {
        const api = harness().load(`${lib}asset-image.ts`);
        {
            const result = api.contentfulImageSources({
                assetId: "image",
                url: "//images.ctfassets.net/image?token=value#preview",
                contentType,
                width: 640,
                alt: "Image",
            });
            assert.equal(result.src, "//images.ctfassets.net/image?token=value&w=640#preview");
            assert.equal(
                result.srcSet,
                "//images.ctfassets.net/image?token=value&w=320#preview 320w, //images.ctfassets.net/image?token=value&w=640#preview 640w",
            );
        }
    });
}

for (const [caseName, [configured, expected]] of [
    ['["cdn.eu.contentful.com", "cdn.eu.contentful.com"]', ["cdn.eu.contentful.com", "cdn.eu.contentful.com"]],
    ['[" delivery.example.test ", "delivery.example.test"]', [" delivery.example.test ", "delivery.example.test"]],
    ['[undefined, "cdn.contentful.com"]', [undefined, "cdn.contentful.com"]],
    ['[" ", "cdn.contentful.com"]', ["  ", "cdn.contentful.com"]],
]) {
    test(`asset loading honors the configured Delivery host independently of entry preview: ${caseName}`, async () => {
        {
            let calls = 0;
            const requests = [];
            const preferences = {
                contentfulSpaceId: "space",
                contentfulHost: configured,
                contentfulPreviewHost: "preview.eu.contentful.com",
            };
            const h = harness({
                preferences,
                env: {
                    CONTENTFUL_CDA_TOKEN: "delivery-secret",

                    CONTENTFUL_PREVIEW_TOKEN: "preview-secret",
                },
                fetch: async (url, options) => {
                    calls++;
                    requests.push({
                        protocol: url.protocol,
                        host: url.hostname,
                        path: url.pathname,
                        authorization: options.headers.Authorization,
                    });
                    return { ok: true, status: 200, json: async () => image() };
                },
            });
            const settings = h.load(`${lib}get-config.server.ts`);
            assert.equal(
                settings.getContentfulConfig(preferences, { enabled: true, locale: "en-US" }).host,
                "preview.eu.contentful.com",
            );
            assert.equal(settings.getContentfulDeliveryConfig(preferences, "en-US").host, expected);
            assert.equal(settings.getContentfulDeliveryConfig(preferences, "en-US").previewMode, false);
            assert.ok(await h.load(`${lib}asset.server.ts`).loadContentfulAsset({ assetId: "asset1", context: {} }));
            assert.equal(calls, 1);
            assert.deepEqual(requests, [
                {
                    protocol: "https:",
                    host: expected,
                    path: "/spaces/space/environments/master/assets/asset1",
                    authorization: "Bearer delivery-secret",
                },
            ]);
            assert.doesNotMatch(JSON.stringify(h.events), /delivery-secret|preview-secret/);
        }
    });
}

test("published image loaders read current-site preferences on each request without returning settings", async () => {
    const preferences = {
        contentfulSpaceId: "site-a",
        contentfulEnvironment: "env-a",
        contentfulHost: "cdn.eu.contentful.com",
        contentfulFetchRetries: 0,
    };
    const calls = [];
    const h = harness({
        preferences,
        env: { CONTENTFUL_CDA_TOKEN: "mrt-secret" },
        fetch: async (url, options) => {
            calls.push({ url, options });
            return { ok: true, status: 200, json: async () => image() };
        },
    });
    const context = { locale: "fr-FR" };
    const loader = h.load(`${lib}asset.server.ts`);
    const first = await loader.loadContentfulAsset({ assetId: "asset1", context });
    assert.equal(calls[0].url.hostname, "cdn.eu.contentful.com");
    assert.match(calls[0].url.pathname, /spaces\/site-a\/environments\/env-a/);
    assert.equal(calls[0].url.searchParams.get("locale"), "fr-FR");
    assert.equal(calls[0].options.headers.Authorization, "Bearer mrt-secret");
    preferences.contentfulSpaceId = "site-b";
    preferences.contentfulEnvironment = "env-b";
    context.locale = "de-DE";
    const second = await loader.loadContentfulAsset({ assetId: "asset1", context });
    assert.match(calls[1].url.pathname, /spaces\/site-b\/environments\/env-b/);
    assert.equal(calls[1].url.searchParams.get("locale"), "de-DE");
    assert.doesNotMatch(JSON.stringify({ first, second }), /site-a|site-b|env-a|env-b|mrt-secret|fetchRetries/);
});

for (const [caseName, locale] of [
    ["undefined", undefined],
    ['""', ""],
    ['"*"', "*"],
]) {
    test(`image loading stops without a valid storefront locale instead of choosing a default language: ${caseName}`, async () => {
        {
            let calls = 0;
            const h = harness({
                env: { CONTENTFUL_CDA_TOKEN: "delivery" },
                mocks: { "@/lib/utils.server": { getSite: () => ({ locale }) } },
                fetch: async () => {
                    calls++;
                    return { ok: true, status: 200, json: async () => image() };
                },
            });
            assert.equal(
                await h.load(`${lib}asset.server.ts`).loadContentfulAsset({ assetId: "asset1", context: {} }),
                null,
            );
            assert.equal(calls, 0);
        }
    });
}

test("Page Designer image loading resolves default to the selected site's actual locale", async () => {
    let locale;
    const h = harness({
        env: { CONTENTFUL_CDA_TOKEN: "delivery" },
        fetch: async (url) => {
            locale = url.searchParams.get("locale");
            return { ok: true, status: 200, json: async () => image() };
        },
    });
    const context = { locale: "default", get: () => ({ site: { defaultLocale: "de-DE" } }) };
    assert.ok(await h.load(`${lib}asset.server.ts`).loadContentfulAsset({ assetId: "asset1", context }));
    assert.equal(locale, "de-DE");
});

test("direct image helper returns component-ready data and retains the legacy asset API", async () => {
    let calls = 0;
    const h = harness({
        env: { CONTENTFUL_CDA_TOKEN: "secret" },
        fetch: async () => {
            calls++;
            return { ok: true, status: 200, json: async () => image() };
        },
    });
    const direct = h.load(`${lib}load-image.server.ts`).loadContentfulImage;
    const data = await direct({ assetId: "asset1", context: {} });
    const component = h.load("components/contentful-image/index.tsx").default;
    const markup = renderToStaticMarkup(React.createElement(component, { data }));
    assert.match(markup, /alt="Private image description"/);
    assert.match(markup, /srcSet=/);
    assert.deepEqual(
        data,
        await h.load(`${lib}asset.server.ts`).loadContentfulAsset({ assetId: "asset1", context: {} }),
    );
    assert.equal(calls, 2);
});

test("published image accepts a dotted provider asset ID", async () => {
    const h = harness({ fetch: async () => ({ ok: true, json: async () => image("image.v2") }) });
    const result = await h.load(`${lib}asset.server.ts`).fetchContentfulAsset(config, "secret", "image.v2");
    assert.equal(result.assetId, "image.v2");
});

for (const [caseName, assetId] of [
    ["current-directory token", "."],
    ["parent-directory token", ".."],
]) {
    test(`published image rejects ${caseName} before preferences or fetch`, async () => {
        let fetches = 0;
        const h = harness({
            fetch: async () => {
                fetches++;
                return { ok: true, json: async () => image() };
            },
        });
        await h.load(`${lib}asset.server.ts`).loadContentfulAsset({ assetId, context: {} });
        assert.deepEqual({ preferences: h.preferenceReads, fetches }, { preferences: 0, fetches: 0 });
    });
}
