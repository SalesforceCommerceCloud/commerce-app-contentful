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
/** Build a Delivery asset fixture, allowing tests to replace file metadata independently. */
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

/** Create one standalone published video file, retaining Contentful's protocol-relative URL. */
function video(id = "video1", file = {}) {
    return image(id, { url: "//videos.ctfassets.net/space/video.mp4", contentType: "video/mp4", ...file });
}

test("video fetching uses Delivery credentials, locale and latest metadata without content caching", async () => {
    const requests = [];
    let calls = 0;
    const preferences = {
        contentfulSpaceId: "space",
        contentfulHost: "delivery.example.test",
        contentfulFetchRetries: 0,
    };
    const h = harness({
        preferences,
        env: { CONTENTFUL_CDA_TOKEN: "delivery-secret", CONTENTFUL_PREVIEW_TOKEN: "preview-secret" },
        fetch: async (url, options) => {
            calls++;
            requests.push({
                host: url.hostname,
                locale: url.searchParams.get("locale"),
                authorization: options.headers.Authorization,
            });
            const result = video();
            result.fields.description = `Revision ${calls}`;
            return { ok: true, status: 200, json: async () => result };
        },
    });
    const api = h.load(`${lib}asset.server.ts`);
    assert.equal((await api.loadContentfulVideoAsset({ assetId: "video1", context: {} })).label, "Revision 1");
    assert.equal((await api.loadContentfulVideoAsset({ assetId: "video1", context: {} })).label, "Revision 2");
    assert.equal(calls, 2);
    assert.deepEqual(
        requests,
        Array(2).fill({ host: "delivery.example.test", locale: "fr", authorization: "Bearer delivery-secret" }),
    );
    assert.doesNotMatch(JSON.stringify(h.events), /secret|Revision|video\.mp4/);
});

test("video adaptation rejects non-video and missing files without accepting draft configuration", async () => {
    const payload = video();
    let calls = 0;
    const h = harness({
        fetch: async () => {
            calls++;
            return { ok: true, status: 200, json: async () => payload };
        },
    });
    const api = h.load(`${lib}asset.server.ts`);
    assert.equal(await api.fetchContentfulVideoAsset({ ...config, previewMode: true }, "secret", "video1"), null);
    assert.equal(calls, 0);
});

for (const [caseName, invalid] of [
    ['image("video1")', image("video1")],
    ['video("video1", { url: "" })', video("video1", { url: "" })],
    ['video("video1", { contentType: "application/pdf" })', video("video1", { contentType: "application/pdf" })],
    [
        '{ sys: { id: "video1" }, fields: { file: { en: {} } } }',
        { sys: { id: "video1" }, fields: { file: { en: {} } } },
    ],
]) {
    test(`video adaptation rejects non-video and missing files without accepting draft configuration: ${caseName}`, async () => {
        let payload = video();
        let calls = 0;
        const h = harness({
            fetch: async () => {
                calls++;
                return { ok: true, status: 200, json: async () => payload };
            },
        });
        const api = h.load(`${lib}asset.server.ts`);
        assert.equal(await api.fetchContentfulVideoAsset({ ...config, previewMode: true }, "secret", "video1"), null);
        assert.equal(calls, 0);
        {
            payload = invalid;
            assert.equal(await api.fetchContentfulVideoAsset(config, "secret", "video1"), null);
        }
    });
}

for (const [caseName, contentType] of [
    ['"video/mp4"', "video/mp4"],
    ['"video/webm"', "video/webm"],
    ['"video/quicktime"', "video/quicktime"],
]) {
    test(`video adaptation rejects non-video and missing files without accepting draft configuration: ${caseName}`, async () => {
        let payload = video();
        let calls = 0;
        const h = harness({
            fetch: async () => {
                calls++;
                return { ok: true, status: 200, json: async () => payload };
            },
        });
        const api = h.load(`${lib}asset.server.ts`);
        assert.equal(await api.fetchContentfulVideoAsset({ ...config, previewMode: true }, "secret", "video1"), null);
        assert.equal(calls, 0);
        {
            payload = video("video1", { contentType });
            const result = await api.fetchContentfulVideoAsset(config, "secret", "video1");
            assert.equal(result.contentType, contentType);
            assert.equal(result.url, "//videos.ctfassets.net/space/video.mp4");
            assert.equal(result.width, undefined);
            assert.equal(result.posterUrl, undefined);
        }
    });
}

test("invalid video IDs never read preferences or tokens and transient failures do not reuse content", async () => {
    let preferenceReads = 0;
    let tokenReads = 0;
    const responses = [
        async () => ({ ok: true, status: 200, json: async () => video() }),
        async () => ({ ok: false, status: 404 }),
        async () => {
            throw new Error("Private network failure");
        },
    ];
    const h = harness({
        mocks: {},
        env: new Proxy(
            {},
            {
                get() {
                    tokenReads++;
                    throw new Error("Unexpected token read");
                },
            },
        ),
        fetch: async () => responses.shift()(),
        preferences: new Proxy(
            {},
            {
                get() {
                    preferenceReads++;
                    throw new Error("Unexpected preference read");
                },
            },
        ),
    });
    const api = h.load(`${lib}asset.server.ts`);
    assert.equal(preferenceReads, 0);
    assert.equal(h.preferenceReads, 0);
    assert.equal(tokenReads, 0);
    assert.ok(await api.fetchContentfulVideoAsset(config, "secret", "video1"));
    assert.equal(await api.fetchContentfulVideoAsset(config, "secret", "video1"), null);
    assert.equal(await api.fetchContentfulVideoAsset(config, "secret", "video1", h.diagnostic), null);
    assert.doesNotMatch(JSON.stringify(h.events), /Private network failure/);
});

for (const [caseName, assetId] of [
    ['""', ""],
    ['"../invalid"', "../invalid"],
    ["{}", {}],
    ["4", 4],
]) {
    test(`invalid video IDs never read preferences or tokens and transient failures do not reuse content: ${caseName}`, async () => {
        let preferenceReads = 0;
        let tokenReads = 0;
        const h = harness({
            mocks: {},
            env: new Proxy(
                {},
                {
                    get() {
                        tokenReads++;
                        throw new Error("Unexpected token read");
                    },
                },
            ),
            fetch: async () => ({ ok: true, status: 200, json: async () => video() }),
            preferences: new Proxy(
                {},
                {
                    get() {
                        preferenceReads++;
                        throw new Error("Unexpected preference read");
                    },
                },
            ),
        });
        const api = h.load(`${lib}asset.server.ts`);
        {
            assert.equal(await api.loadContentfulVideoAsset({ assetId, context: {} }), null);
        }

        assert.equal(preferenceReads, 0);
        assert.equal(h.preferenceReads, 0);
        assert.equal(tokenReads, 0);
        assert.ok(await api.fetchContentfulVideoAsset(config, "secret", "video1"));
    });
}

test("video loader handles missing IDs and unavailable optional posters while fetching valid selections", async () => {
    const calls = [];
    const h = harness({
        env: { CONTENTFUL_CDA_TOKEN: "secret" },
        fetch: async (url) => {
            const id = url.pathname.split("/").at(-1);
            calls.push([id === "video1" ? "video" : "poster", id]);
            return id === "missing"
                ? { ok: false, status: 404 }
                : {
                      ok: true,
                      status: 200,
                      json: async () => (id === "video1" ? video() : image(id)),
                  };
        },
    });
    const loader = h.load("components/contentful-video/loaders.server.ts").loadContentfulVideo;
    assert.equal(calls.length, 0);
    const data = { contentfulAsset: { assetId: "video1" }, posterAsset: { assetId: "missing" } };
    const first = await loader({ componentData: { data }, context: {} });
    assert.equal(first.url, "//videos.ctfassets.net/space/video.mp4");
    assert.equal(first.posterUrl, undefined);
    data.posterAsset.assetId = "poster";
    const second = await loader({ componentData: { data }, context: {} });
    assert.equal(second.posterUrl, "//images.ctfassets.net/space/image.jpg");
    assert.equal(second.locale, "fr");
    assert.deepEqual(calls, [
        ["video", "video1"],
        ["poster", "missing"],
        ["video", "video1"],
        ["poster", "poster"],
    ]);
});

for (const [caseName, contentfulAsset] of [
    ["null", null],
    ["undefined", undefined],
    ['{ assetId: " " }', { assetId: " " }],
    ["{ assetId: 4 }", { assetId: 4 }],
]) {
    test(`video loader handles missing IDs and unavailable optional posters while fetching valid selections: ${caseName}`, async () => {
        const calls = [];
        const h = harness({
            env: { CONTENTFUL_CDA_TOKEN: "secret" },
            fetch: async (url) => {
                const id = url.pathname.split("/").at(-1);
                calls.push([id === "video1" ? "video" : "poster", id]);
                return id === "missing"
                    ? { ok: false, status: 404 }
                    : {
                          ok: true,
                          status: 200,
                          json: async () => (id === "video1" ? video() : image(id)),
                      };
            },
        });
        const loader = h.load("components/contentful-video/loaders.server.ts").loadContentfulVideo;
        {
            assert.equal(await loader({ componentData: { data: { contentfulAsset } }, context: {} }), null);
        }

        assert.equal(calls.length, 0);
    });
}

test("native video SSR retains controls, file MIME, optional poster and accessible caption controls", () => {
    const component = harness().load("components/contentful-video/index.tsx");
    const data = {
        assetId: "video1",
        url: "//videos.ctfassets.net/a.mp4",
        contentType: "video/mp4",
        label: "Asset description",
        locale: "fr_FR",
        posterUrl: "//images.ctfassets.net/a.jpg",
    };
    /** Render the actual React component with optional authored playback/caption overrides. */
    const render = (props) => renderToStaticMarkup(React.createElement(component.default, { data, ...props }));
    const normal = render({});
    assert.match(normal, /controls=""/);
    assert.match(normal, /playsInline=""/);
    assert.match(normal, /preload="auto"/);
    assert.match(normal, /poster="\/\/images.ctfassets.net\/a.jpg"/);
    assert.match(normal, /aria-label="Asset description"/);
    assert.match(normal, /<source src="\/\/videos.ctfassets.net\/a.mp4" type="video\/mp4"/);
    assert.doesNotMatch(normal, /autoPlay|muted|loop|crossorigin|<track/);
    assert.match(render({ autoPlay: true, loop: true }), /autoPlay="" muted="" loop=""/);
    assert.match(render({ muted: true }), /muted=""/);
    assert.match(render({ preload: "none", videoLabel: "Custom" }), /preload="none"/);
    assert.match(render({ videoLabel: "Custom" }), /aria-label="Custom"/);
    const captions = render({ captionsUrl: "https://assets.ctfassets.net/a.vtt" });
    assert.match(captions, /crossorigin="anonymous"/);
    assert.match(
        captions,
        /<track kind="captions" src="https:\/\/assets.ctfassets.net\/a.vtt" srcLang="fr-FR" label="Captions" default=""/,
    );
    assert.match(render({ captionsUrl: "https://example.test/a.vtt", captionsLanguage: "en_US" }), /srcLang="en-US"/);
    assert.equal(render({ data: null }), "");
    assert.equal(component.fallback(), null);
    assert.equal(typeof component.loader, "function");
});

for (const [region, origin] of [
    ["US", "https://images.ctfassets.net"],
    ["EU", "https://images.eu.ctfassets.net"],
]) {
    test(`media CSP permits ${region} Contentful images`, () => {
        const contributor = harness().load(`${lib}csp.server.ts`).createContentfulCspContributor();
        assert.ok(contributor.contribute()["img-src"].includes(origin));
    });
}

test("media CSP adds explicit Contentful delivery origins without changing the existing contributor identity", () => {
    const contributor = harness().load(`${lib}csp.server.ts`).createContentfulCspContributor();
    assert.equal(contributor.id, "contentful-images");
    const directives = contributor.contribute();
    assert.ok(directives["img-src"].includes("https://images.ctfassets.net"));
    assert.doesNotMatch(JSON.stringify(directives), /\*/);
});

for (const [caseName, origin] of [
    ['"https://videos.ctfassets.net"', "https://videos.ctfassets.net"],
    ['"https://assets.ctfassets.net"', "https://assets.ctfassets.net"],
    ['"https://downloads.ctfassets.net"', "https://downloads.ctfassets.net"],
    ['"https://videos.eu.ctfassets.net"', "https://videos.eu.ctfassets.net"],
]) {
    test(`media CSP adds explicit Contentful delivery origins without changing the existing contributor identity: ${caseName}`, () => {
        const contributor = harness().load(`${lib}csp.server.ts`).createContentfulCspContributor();
        assert.equal(contributor.id, "contentful-images");
        const directives = contributor.contribute();
        assert.ok(directives["img-src"].includes("https://images.ctfassets.net"));
        {
            assert.ok(directives["media-src"].includes(origin));
        }

        assert.doesNotMatch(JSON.stringify(directives), /\*/);
    });
}

test("direct video helper assembles complete render data with one settings read and parallel poster fetching", async () => {
    const started = [];
    const pending = [];
    const h = harness({
        env: { CONTENTFUL_CDA_TOKEN: "secret" },
        locale: "fr_FR",
        fetch: (url) =>
            new Promise((resolve) => {
                const id = url.pathname.split("/").at(-1);
                started.push(id);
                pending.push(() =>
                    resolve({ ok: true, status: 200, json: async () => (id === "video1" ? video() : image(id)) }),
                );
            }),
    });
    const helper = h.load(`${lib}load-video.server.ts`).loadContentfulVideo;
    const loading = helper({ assetId: "video1", posterAssetId: "poster", context: {} });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(started, ["video1", "poster"]);
    assert.equal(h.preferenceReads, 1);
    pending.forEach((finish) => finish());
    const data = await loading;
    assert.equal(data.locale, "fr_FR");
    assert.equal(data.posterUrl, "//images.ctfassets.net/space/image.jpg");
    const component = h.load("components/contentful-video/index.tsx").default;
    const html = renderToStaticMarkup(
        React.createElement(component, { data, captionsUrl: "//assets.ctfassets.net/captions.vtt" }),
    );
    assert.match(html, /srcLang="fr-FR"/);
    assert.match(html, /poster="\/\/images.ctfassets.net\/space\/image.jpg"/);
    assert.doesNotMatch(JSON.stringify(data), /secret/);
});

test("direct video helper rejects invalid selections before settings and keeps a missing poster optional", async () => {
    const requests = [];
    const h = harness({
        env: { CONTENTFUL_CDA_TOKEN: "secret" },
        fetch: async (url) => {
            const id = url.pathname.split("/").at(-1);
            requests.push(id);
            return id === "video1" ? { ok: true, status: 200, json: async () => video() } : { ok: false, status: 404 };
        },
    });
    const helper = h.load(`${lib}load-video.server.ts`).loadContentfulVideo;
    assert.equal(await helper({ assetId: "../invalid", posterAssetId: "poster", context: {} }), null);
    assert.equal(h.preferenceReads, 0);
    assert.deepEqual(requests, []);
    const data = await helper({ assetId: "video1", posterAssetId: "missing", context: {} });
    assert.equal(data.posterUrl, undefined);
    assert.equal(data.locale, "fr");
    assert.equal(await helper({ assetId: "missing", context: {} }), null);
    const withoutPoster = await helper({ assetId: "video1", context: {} });
    assert.equal(withoutPoster.posterUrl, undefined);
});

test("published video accepts a dotted provider asset ID", async () => {
    const h = harness({
        fetch: async () => ({ ok: true, json: async () => image("video.v2", { contentType: "video/mp4" }) }),
    });
    const result = await h.load(`${lib}asset.server.ts`).fetchContentfulVideoAsset(config, "secret", "video.v2");
    assert.equal(result.assetId, "video.v2");
});

for (const [caseName, assetId] of [
    ["current-directory token", "."],
    ["parent-directory token", ".."],
]) {
    test(`published video rejects ${caseName} before preferences or fetch`, async () => {
        let fetches = 0;
        const h = harness({
            fetch: async () => {
                fetches++;
                return { ok: true, json: async () => image() };
            },
        });
        await h.load(`${lib}asset.server.ts`).loadContentfulVideoAsset({ assetId, context: {} });
        assert.deepEqual({ preferences: h.preferenceReads, fetches }, { preferences: 0, fetches: 0 });
    });
}

test("direct video helper reuses the resolved request locale for captions", async () => {
    let localeReads = 0;
    const h = harness({
        env: { CONTENTFUL_CDA_TOKEN: "delivery-secret" },
        fetch: async () => ({ ok: true, json: async () => video() }),
        mocks: {
            "@/lib/utils.server": {
                getSite: () => {
                    localeReads++;
                    return { locale: "fr_FR" };
                },
            },
        },
    });
    const data = await h.load(`${lib}asset.server.ts`).loadContentfulVideo({ assetId: "video1", context: {} });
    assert.deepEqual({ localeReads, locale: data.locale }, { localeReads: 1, locale: "fr_FR" });
});
