"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const test = require("node:test");
const ts = require("typescript");
const base = path.resolve(__dirname, "../../package/storefront-next/src/extensions/contentful/lib");
function load(name, env = {}, mocks = {}, globals = {}) {
    const source = fs.readFileSync(path.join(base, name), "utf8");
    const js = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            esModuleInterop: false,
            ignoreDeprecations: "6.0",
            target: ts.ScriptTarget.ES2022,
            jsx: ts.JsxEmit.ReactJSX,
        },
    }).outputText;
    const exports = {};
    vm.runInNewContext(js, {
        exports,
        module: { exports },
        URL,
        Request,
        Response,
        Buffer,
        AbortSignal,
        setTimeout,
        clearTimeout,
        process: { env },
        require(id) {
            if (id === "react-i18next") {
                return { useTranslation: () => ({ t: (key) => key }) };
            }
            if (id in mocks) {
                return mocks[id];
            }
            if (id === "@salesforce/storefront-next-runtime/data-store") {
                return { getSitePreferencesLazy: async (context) => context?.preferences ?? {} };
            }
            if (id === "./preview-settings.server") {
                return load("preview-settings.server.ts", env, mocks, globals);
            }
            if (id === "./request.server") {
                return load("request.server.ts", env, mocks, globals);
            }
            if (id === "./resource-id") {
                return load("resource-id.ts", env, mocks, globals);
            }
            if (id === "node:crypto") {
                return require(id);
            }
            if (id === "./preview-csp.server") {
                return load("preview-csp.server.ts", env, mocks, globals);
            }
            if (id === "./content-preview-types") {
                return load("content-preview-types.ts");
            }
            throw new Error(`Unexpected import: ${id}`);
        },
        ...globals,
    });
    return exports;
}
const json = (value) => JSON.parse(JSON.stringify(value));
const env = { CONTENTFUL_PREVIEW_SECRET: "private-secret", CONTENTFUL_PREVIEW_TOKEN: "preview-api-token" };
const request = (search) => new Request(`https://store.test/contentful-preview?${search}`);

test("preview authorization fails closed and serializes only safe locale/state", () => {
    const api = load("content-preview.server.ts", env);
    assert.deepEqual(json(api.getContentPreview(request(""), "en-US")), { enabled: false, locale: "en-US" });
    assert.deepEqual(json(api.getContentPreview(request("cfpreview=private-secret&cf_locale=fr-FR"), "en-US")), {
        enabled: true,
        locale: "fr-FR",
    });
    assert.equal(
        JSON.stringify(api.getContentPreview(request("cfpreview=private-secret"), "en-US")).includes("secret"),
        false,
    );
    const config = load("get-config.server.ts", env);
    assert.equal(config.getContentfulConfig({}, { enabled: false, locale: "en-US" }).previewMode, false);
    assert.equal(config.getContentfulConfig({}, { enabled: false, locale: "en-US" }).locale, "en-US");
    const preview = config.getContentfulConfig(
        {},
        api.getContentPreview(request("cfpreview=private-secret&cf_locale=de-DE"), "en-US"),
    );
    assert.equal(preview.host, "preview.contentful.com");
    assert.equal(preview.locale, "de-DE");
    assert.equal(config.getContentfulToken(preview.previewMode), "preview-api-token");
});

for (const [caseName, search] of [
    ['"cfpreview"', "cfpreview"],
    ['"cfpreview=wrong"', "cfpreview=wrong"],
    ['"cfpreview=private-secret&cf_locale=*"', "cfpreview=private-secret&cf_locale=*"],
]) {
    test(`preview authorization fails closed and serializes only safe locale/state: ${caseName}`, () => {
        const api = load("content-preview.server.ts", env);
        assert.deepEqual(json(api.getContentPreview(request(""), "en-US")), { enabled: false, locale: "en-US" });
        assert.deepEqual(json(api.getContentPreview(request("cfpreview=private-secret&cf_locale=fr-FR"), "en-US")), {
            enabled: true,
            locale: "fr-FR",
        });
        {
            assert.throws(
                () => api.getContentPreview(request(search), "en-US"),
                (response) => response.status === 403 && response.headers.get("Cache-Control").includes("no-store"),
            );
        }
    });
}

for (const [caseName, missing] of [
    ["{}", {}],
    ['{ CONTENTFUL_PREVIEW_TOKEN: "token" }', { CONTENTFUL_PREVIEW_TOKEN: "token" }],
    ['{ CONTENTFUL_PREVIEW_SECRET: "private-secret" }', { CONTENTFUL_PREVIEW_SECRET: "private-secret" }],
]) {
    test(`preview authorization fails closed and serializes only safe locale/state: ${caseName}`, () => {
        const api = load("content-preview.server.ts", env);
        assert.deepEqual(json(api.getContentPreview(request(""), "en-US")), { enabled: false, locale: "en-US" });
        assert.deepEqual(json(api.getContentPreview(request("cfpreview=private-secret&cf_locale=fr-FR"), "en-US")), {
            enabled: true,
            locale: "fr-FR",
        });
        {
            assert.throws(
                () =>
                    load("content-preview.server.ts", missing).getContentPreview(
                        request("cfpreview=private-secret"),
                        "en-US",
                    ),
                (response) => response.status === 403,
            );
        }

        assert.equal(
            JSON.stringify(api.getContentPreview(request("cfpreview=private-secret"), "en-US")).includes("secret"),
            false,
        );
    });
}

function protectedResponse() {
    return new Response("body", {
        headers: {
            "Cache-Control": "public, max-age=600",
            "X-Frame-Options": "SAMEORIGIN",
            "Content-Security-Policy":
                "script-src 'nonce-abc'; img-src 'self'; frame-ancestors 'self' https://bm.example.test",
            "Content-Security-Policy-Report-Only": "frame-ancestors 'none'; script-src 'self'",
        },
    });
}

for (const { name, header, expected } of [
    { name: "removes frame options", header: "X-Frame-Options", expected: null },
    { name: "disables response caching", header: "Cache-Control", expected: "private, no-store" },
    { name: "suppresses referrers", header: "Referrer-Policy", expected: "no-referrer" },
    { name: "prevents indexing", header: "X-Robots-Tag", expected: "noindex, nofollow" },
]) {
    test(`preview middleware ${name}`, async () => {
        const api = load("content-preview.server.ts", env);
        const response = await api.contentPreviewMiddleware(
            { request: request("cfpreview=private-secret") },
            async () => protectedResponse(),
        );
        assert.equal(response.headers.get(header), expected);
    });
}

test("preview middleware removes conflicting none from report-only framing", async () => {
    const api = load("content-preview.server.ts", env);
    const response = await api.contentPreviewMiddleware({ request: request("cfpreview=private-secret") }, async () =>
        protectedResponse(),
    );
    assert.equal(response.headers.get("Content-Security-Policy-Report-Only").includes("'none'"), false);
});

test("preview middleware preserves thrown response identity", async () => {
    const api = load("content-preview.server.ts", env);
    const failure = protectedResponse();
    await assert.rejects(
        api.contentPreviewMiddleware({ request: request("cfpreview=private-secret") }, async () => {
            throw failure;
        }),
        (error) => error === failure,
    );
});

test("preview middleware prevents caching thrown responses", async () => {
    const api = load("content-preview.server.ts", env);
    await assert.rejects(
        api.contentPreviewMiddleware({ request: request("cfpreview=private-secret") }, async () => {
            throw protectedResponse();
        }),
        (error) => error.headers.get("Cache-Control") === "private, no-store",
    );
});

test("unauthorized preview middleware never calls downstream rendering", async () => {
    const api = load("content-preview.server.ts", env);
    let calls = 0;
    await api
        .contentPreviewMiddleware({ request: request("cfpreview=bad") }, async () => {
            calls++;
            return new Response("draft");
        })
        .catch(() => {});
    assert.equal(calls, 0);
});

for (const { name, preferences, expected } of [
    { name: "script nonce", preferences: {}, expected: "script-src 'nonce-abc'" },
    { name: "image policy", preferences: {}, expected: "img-src 'self'" },
    { name: "Business Manager origin", preferences: {}, expected: "https://bm.example.test" },
    {
        name: "US editor",
        preferences: { contentfulHost: "cdn.contentful.com" },
        expected: "https://app.contentful.com",
    },
    {
        name: "EU editor",
        preferences: { contentfulHost: "cdn.eu.contentful.com" },
        expected: "https://app.eu.contentful.com",
    },
]) {
    test(`preview middleware preserves the ${name} CSP source`, async () => {
        const api = load("content-preview.server.ts", env);
        const response = await api.contentPreviewMiddleware(
            { request: request("cfpreview=private-secret"), context: { preferences: { ...preferences } } },
            async () =>
                new Response("draft", {
                    headers: {
                        "Content-Security-Policy":
                            "script-src 'nonce-abc'; img-src 'self'; frame-ancestors 'self' https://bm.example.test",
                    },
                }),
        );
        assert.ok(response.headers.get("Content-Security-Policy").includes(expected));
    });
}

test("preview and delivery fetch current content each time without reusing previous results", async () => {
    const mappings = load("mappings.ts");
    const configuredMappings = mappings.parseMappings({
        textPanel: { renderer: "Test.textPanel", fields: { heading: "heading" } },
    });
    const adapter = load("props.ts");
    let calls = 0;
    let requestFailure = () => {};
    const fetchedLocales = [];
    const api = load(
        "entry.server.ts",
        {},
        {
            "./props": adapter,
            "./mappings": mappings,
            "./diagnostics": { diagnosticErrorType: () => "Error" },
        },
        {
            fetch: async (url) => {
                fetchedLocales.push(url.searchParams.get("locale"));
                calls++;
                requestFailure();
                return {
                    ok: true,
                    json: async () => ({
                        items: [
                            {
                                sys: { id: "entry", contentType: { sys: { id: "textPanel" } } },
                                fields: { heading: `Save ${calls}` },
                            },
                        ],
                    }),
                };
            },
        },
    );
    const config = {
        spaceId: "space",
        environment: "master",
        host: "preview.contentful.com",
        previewMode: true,
        locale: "fr-FR",
    };
    const first = await api.fetchContentfulEntry(config, "token", "entry", undefined, configuredMappings);
    const second = await api.fetchContentfulEntry(config, "token", "entry", undefined, configuredMappings);
    assert.notEqual(first.props.heading, second.props.heading);
    assert.equal(second.source.entryId, "entry");
    assert.deepEqual(fetchedLocales, ["fr-FR", "fr-FR"]);
    requestFailure = () => {
        throw new Error("upstream");
    };
    assert.equal(await api.fetchContentfulEntry(config, "token", "entry", undefined, configuredMappings), null);
    requestFailure = () => {};
    const delivery = { ...config, previewMode: false, host: "cdn.contentful.com" };
    const published = await api.fetchContentfulEntry(delivery, "token", "entry", undefined, configuredMappings);
    const nextPublished = await api.fetchContentfulEntry(delivery, "token", "entry", undefined, configuredMappings);
    assert.notEqual(nextPublished.props.heading, published.props.heading);
    requestFailure = () => {
        throw new Error("upstream");
    };
    assert.equal(await api.fetchContentfulEntry(delivery, "token", "entry", undefined, configuredMappings), null);
    assert.equal(published.source, undefined);
});

test("inspector provenance respects renamed props, linked assets/entries, defaults and nested occurrences", () => {
    const adapter = load("props.ts");
    const parser = load("mappings.ts");
    const mappings = parser.parseMappings({
        article: {
            renderer: "Custom.article",
            fields: {
                heading: "title",
                imageUrl: "image.fields.file.url",
                author: "author.fields.name",
                missing: "missing",
            },
            defaults: { missing: "Default" },
            regions: { main: "sections" },
        },
        section: { renderer: "Custom.section", fields: { heading: "label" } },
    });
    const link = (id, linkType = "Entry") => ({ sys: { type: "Link", id, linkType } });
    const root = {
        sys: { id: "root", contentType: { sys: { id: "article" } } },
        fields: { title: "Title", image: link("asset", "Asset"), author: link("author"), sections: [link("section")] },
    };
    const section = { sys: { id: "section", contentType: { sys: { id: "section" } } }, fields: { label: "Section" } };
    const assets = new Map([["asset", { sys: { id: "asset" }, fields: { file: { url: "image" } } }]]);
    const entries = new Map([
        ["author", { sys: { id: "author" }, fields: { name: "Name" } }],
        ["section", section],
    ]);
    const data = adapter.adaptContentfulProps(root, assets, mappings, entries, undefined, true);
    assert.deepEqual(json(data.source.fields.heading), { entryId: "root", fieldId: "title" });
    assert.deepEqual(json(data.source.fields.imageUrl), { assetId: "asset", fieldId: "file" });
    assert.deepEqual(json(data.source.fields.author), { entryId: "author", fieldId: "name" });
    assert.equal(data.source.fields.missing, undefined);
    assert.equal(data.props.missing, "Default");
    const tree = load("component-tree.ts").createContentfulComponentTree(data, "pd-owner");
    assert.equal(tree.regions[0].components[0].contentfulSource.entryId, "section");
    assert.equal(tree.regions[0].components[0].id, "pd-owner:contentful:root/main/0");
    const contexts = [];
    const hooks = load(
        "content-preview.tsx",
        {},
        {
            react: {
                createContext: (value) => {
                    const context = { value };
                    contexts.push(context);
                    return context;
                },
                useContext: (context) => context.value,
            },
        },
    );
    contexts[0].value = {
        enabled: true,
        locale: "fr-FR",
        tagField: (field) => ({
            ...(field.entryId ? { "data-contentful-entry-id": field.entryId } : {}),
            ...(field.assetId ? { "data-contentful-asset-id": field.assetId } : {}),
            "data-contentful-field-id": field.fieldId,
            "data-contentful-locale": field.locale,
        }),
    };
    contexts[1].value = data.source;
    assert.deepEqual(json(hooks.useContentfulInspector()("heading")), {
        "data-contentful-entry-id": "root",
        "data-contentful-field-id": "title",
        "data-contentful-locale": "fr-FR",
    });
    assert.equal(
        hooks.useContentfulInspector(tree.regions[0].components[0])("heading")["data-contentful-entry-id"],
        "section",
    );
    assert.equal(hooks.useContentfulInspector()("imageUrl")["data-contentful-asset-id"], "asset");
    assert.deepEqual(json(hooks.useContentfulInspector()("missing")), {});
    contexts[0].value.enabled = false;
    assert.deepEqual(json(hooks.useContentfulInspector()("heading")), {});
});

test("SDK save bridge debounces refresh, cleans up and does not initialize or patch raw data", () => {
    let callback;
    let pending;
    let saves = 0;
    let removed = 0;
    const errors = [];
    const sdk = {
        subscribe: (event, options) => {
            assert.equal(event, "save");
            assert.equal(options.data, undefined);
            callback = options.callback;
            return () => removed++;
        },
        init: () => assert.fail("initialization belongs to ContentfulLivePreviewProvider"),
    };
    const session = load(
        "content-preview-session.ts",
        {},
        {},
        {
            setTimeout: (fn) => {
                pending = fn;
                return 1;
            },
            clearTimeout: () => {
                pending = undefined;
            },
        },
    );
    const stop = session.subscribeContentPreviewSaves(
        sdk,
        () => saves++,
        () => errors.push("failure"),
    );
    callback();
    callback();
    pending();
    assert.equal(saves, 1);
    callback();
    stop();
    assert.equal(pending, undefined);
    callback();
    assert.equal(saves, 1);
    assert.equal(removed, 1);
    assert.deepEqual(errors, []);
});

test("SDK save subscription errors are reported without leaking upstream details", () => {
    let errors = 0;
    const stop = load("content-preview-session.ts").subscribeContentPreviewSaves(
        {
            subscribe: () => {
                throw new Error("private details");
            },
        },
        () => assert.fail(),
        (...args) => {
            assert.equal(args.length, 0);
            errors++;
        },
    );
    stop();
    assert.equal(errors, 1);
});

test("preview CSP contributor retains its independent identity", () => {
    assert.equal(load("preview-csp.server.ts").createContentfulPreviewCspContributor().id, "contentful-preview");
});

for (const { name, enabled, expected } of [
    { name: "disabled by default", enabled: undefined, expected: false },
    { name: "explicitly enabled", enabled: true, expected: true },
]) {
    test(`preview CSP contributor is ${name}`, () => {
        const contributor = load("preview-csp.server.ts").createContentfulPreviewCspContributor(enabled);
        assert.equal(contributor.isActive({ baseDirectives: {} }), expected);
    });
}

test("preview CSP contributor provides the editor framing origin", () => {
    const contributor = load("preview-csp.server.ts").createContentfulPreviewCspContributor();
    assert.deepEqual(json(contributor.contribute({ baseDirectives: {} })), {
        "frame-ancestors": ["https://app.contentful.com"],
    });
});

test("preview CSP contribution preserves the base directives", () => {
    const contributor = load("preview-csp.server.ts").createContentfulPreviewCspContributor();
    const context = { baseDirectives: { "img-src": ["'self'"] } };
    contributor.contribute(context);
    assert.deepEqual(context.baseDirectives, { "img-src": ["'self'"] });
});

test("media CSP does not enable preview framing", () => {
    const directives = load("csp.server.ts").createContentfulCspContributor().contribute();
    assert.equal(directives["frame-ancestors"], undefined);
});

function framedResponse() {
    return new Response("", {
        headers: {
            "Content-Security-Policy":
                "frame-ancestors 'self' https://bm.example.test https://app.contentful.com; script-src 'nonce-example'",
            "X-Frame-Options": "SAMEORIGIN",
            "Cache-Control": "public, max-age=60",
        },
    });
}

test("preview CSP application is idempotent", () => {
    const api = load("preview-csp.server.ts");
    const response = framedResponse();
    api.applyContentfulPreviewCsp(response, "https://app.contentful.com");
    const first = response.headers.get("Content-Security-Policy");
    api.applyContentfulPreviewCsp(response, "https://app.contentful.com");
    assert.equal(response.headers.get("Content-Security-Policy"), first);
});

test("preview CSP deduplicates the editor origin", () => {
    const response = framedResponse();
    load("preview-csp.server.ts").applyContentfulPreviewCsp(response, "https://app.contentful.com");
    assert.equal(response.headers.get("Content-Security-Policy").match(/https:\/\/app\.contentful\.com/g).length, 1);
});

for (const { name, directive } of [
    { name: "existing BM ancestor", directive: "https://bm.example.test" },
    { name: "script nonce", directive: "script-src 'nonce-example'" },
]) {
    test(`preview CSP preserves the ${name}`, () => {
        const response = framedResponse();
        load("preview-csp.server.ts").applyContentfulPreviewCsp(response, "https://app.contentful.com");
        assert.ok(response.headers.get("Content-Security-Policy").includes(directive));
    });
}

for (const { header, expected } of [
    { header: "X-Frame-Options", expected: "SAMEORIGIN" },
    { header: "Cache-Control", expected: "public, max-age=60" },
]) {
    test(`preview CSP leaves ${header} to middleware`, () => {
        const response = framedResponse();
        load("preview-csp.server.ts").applyContentfulPreviewCsp(response, "https://app.contentful.com");
        assert.equal(response.headers.get(header), expected);
    });
}

test("preview CSP adds framing to a bare response", () => {
    const response = new Response("");
    load("preview-csp.server.ts").applyContentfulPreviewCsp(response, "https://app.contentful.com");
    assert.equal(response.headers.get("Content-Security-Policy"), "frame-ancestors 'self' https://app.contentful.com");
});

test("preview CSP does not add a report-only policy", () => {
    const response = new Response("");
    load("preview-csp.server.ts").applyContentfulPreviewCsp(response, "https://app.contentful.com");
    assert.equal(response.headers.has("Content-Security-Policy-Report-Only"), false);
});

for (const [caseName, search] of [
    ['""', ""],
    ['"q=shampoo"', "q=shampoo"],
    ['"cf_locale=fr-FR"', "cf_locale=fr-FR"],
    ['"mode=EDIT"', "mode=EDIT"],
    ['"mode=PREVIEW"', "mode=PREVIEW"],
    ['"cfpreviewExtra=private-secret"', "cfpreviewExtra=private-secret"],
]) {
    test(`shopper headers remain byte-for-byte unchanged across ordinary and Page Designer URLs: ${caseName}`, async () => {
        const api = load("content-preview.server.ts", { ...env, CONTENTFUL_CDA_TOKEN: "delivery-token" });
        const config = load("get-config.server.ts", { ...env, CONTENTFUL_CDA_TOKEN: "delivery-token" });
        {
            const response = new Response("published content", {
                headers: {
                    "Content-Security-Policy":
                        "default-src 'self'; frame-ancestors 'self'; script-src 'nonce-original'",
                    "Content-Security-Policy-Report-Only": "img-src 'self'",
                    "X-Frame-Options": "SAMEORIGIN",
                    "Cache-Control": "public, max-age=300",
                    "Referrer-Policy": "strict-origin-when-cross-origin",
                    "X-Robots-Tag": "index, follow",
                },
            });
            const before = [...response.headers];
            const result = await api.contentPreviewMiddleware({ request: request(search) }, async () => response);
            assert.equal(result, response);
            assert.deepEqual([...result.headers], before);
            assert.equal(await result.text(), "published content");
            const settings = config.getContentfulConfig({}, api.getContentPreview(request(search), "en-US"));
            assert.equal(settings.previewMode, false);
            assert.equal(config.getContentfulToken(settings.previewMode), "delivery-token");
        }
    });
}

for (const [caseName, [settings, search]] of [
    ['[env, "cfpreview=1"]', [env, "cfpreview=1"]],
    ['[env, "cfpreview="]', [env, "cfpreview="]],
    ['[env, "cfpreview=wrong"]', [env, "cfpreview=wrong"]],
    [
        '[{ CONTENTFUL_PREVIEW_TOKEN: "token" }, "cfpreview=private-secret"]',
        [{ CONTENTFUL_PREVIEW_TOKEN: "token" }, "cfpreview=private-secret"],
    ],
    [
        '[{ CONTENTFUL_PREVIEW_SECRET: "private-secret" }, "cfpreview=private-secret"]',
        [{ CONTENTFUL_PREVIEW_SECRET: "private-secret" }, "cfpreview=private-secret"],
    ],
]) {
    test(`spoofed preview requests cannot reach rendering or obtain relaxed CSP: ${caseName}`, async () => {
        {
            const api = load("content-preview.server.ts", settings);
            let calls = 0;
            await assert.rejects(
                api.contentPreviewMiddleware({ request: request(search) }, async () => {
                    calls++;
                    return new Response("draft");
                }),
                (response) => {
                    assert.equal(response.status, 403);
                    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
                    assert.equal(response.headers.get("Content-Security-Policy"), null);
                    return true;
                },
            );
            assert.equal(calls, 0);
        }
    });
}

test("supplied extension preview route gates loading, forwards the request and protects response headers", async () => {
    const security = load("content-preview.server.ts", env);
    const selected = load(
        "entry.server.ts",
        {},
        {
            "./props": load("props.ts"),
            "./mappings": load("mappings.ts"),
            "./diagnostics": { diagnosticErrorType: () => "Error" },
        },
    );
    const calls = [];
    const content = { renderer: "Contentful.textPanel", props: { heading: "Draft" } };
    let contentResult = content;
    const ContentfulContent = () => {};
    const Provider = () => {};
    const route = load("../routes/_empty.contentful-preview.tsx", env, {
        "react-router": { data: (value, init) => ({ value, init }), useLoaderData: () => returned.value },
        "react/jsx-runtime": { jsx: (type, props) => ({ type, props }) },
        "@/components/contentful-content": { default: ContentfulContent },
        "@/components/content-preview-provider": { ContentPreviewProvider: Provider },
        "@/extensions/contentful/lib/content-preview.server": security,
        "@/extensions/contentful/lib/entry.server": selected,
        "@/extensions/contentful/lib/locale.server": { getContentfulLocale: (context) => context.locale },
        "@/extensions/contentful/lib/load-entry.server": {
            loadContentfulEntry: async (args) => {
                calls.push(args);
                return contentResult;
            },
        },
    });
    await assert.rejects(
        route.loader({ request: request("cfpreview=wrong&entryId=entry"), context: {} }),
        (response) => response.status === 403,
    );
    assert.equal(calls.length, 0);
    const context = { locale: "de-DE" };
    const req = request("cfpreview=private-secret&entryId=entry&cf_locale=fr-FR");
    const returned = await route.loader({ request: req, context });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].request, req);
    assert.equal(calls[0].context, context);
    assert.equal(calls[0].entryId, "entry");
    assert.equal(returned.value.content, content);
    assert.deepEqual(json(returned.value.preview), { enabled: true, locale: "fr-FR" });
    assert.equal(returned.value.ownerId, "contentful-preview:entry");
    assert.equal(JSON.stringify(returned.value).includes("private-secret"), false);
    assert.equal(returned.init.headers["Cache-Control"], "private, no-store");
    assert.equal(route.headers()["Referrer-Policy"], "no-referrer");
    assert.equal(route.meta()[0].content, "noindex,nofollow");
    assert.equal(route.shouldRevalidate(), true);
    const rendered = route.default();
    assert.equal(rendered.type, Provider);
    assert.equal(rendered.props.preview, returned.value.preview);
    assert.equal(rendered.props.children.type, ContentfulContent);
    assert.equal(rendered.props.children.props.component.id, "contentful-preview:entry");
    const defaultLocaleResponse = await route.loader({
        request: request("cfpreview=private-secret&entryId=entry"),
        context,
    });
    assert.equal(defaultLocaleResponse.value.preview.locale, "de-DE");
    contentResult = null;
    await assert.rejects(route.loader({ request: req, context }), (response) => response.status === 404);
});

for (const [caseName, search] of [
    ['""', ""],
    ['"entryId=entry"', "entryId=entry"],
    ['"cfpreview=private-secret"', "cfpreview=private-secret"],
    ['"cfpreview=private-secret&entryId=../bad"', "cfpreview=private-secret&entryId=../bad"],
    ['"cfpreview=private-secret&entryId=x%26token%3Dy"', "cfpreview=private-secret&entryId=x%26token%3Dy"],
]) {
    test(`supplied extension preview route gates loading, forwards the request and protects response headers: ${caseName}`, async () => {
        const security = load("content-preview.server.ts", env);
        const selected = load(
            "entry.server.ts",
            {},
            {
                "./props": load("props.ts"),
                "./mappings": load("mappings.ts"),
                "./diagnostics": { diagnosticErrorType: () => "Error" },
            },
        );
        const calls = [];
        const content = { renderer: "Contentful.textPanel", props: { heading: "Draft" } };
        const ContentfulContent = () => {};
        const Provider = () => {};
        const route = load("../routes/_empty.contentful-preview.tsx", env, {
            "react-router": { data: (value, init) => ({ value, init }), useLoaderData: () => ({}) },
            "react/jsx-runtime": { jsx: (type, props) => ({ type, props }) },
            "@/components/contentful-content": { default: ContentfulContent },
            "@/components/content-preview-provider": { ContentPreviewProvider: Provider },
            "@/extensions/contentful/lib/content-preview.server": security,
            "@/extensions/contentful/lib/entry.server": selected,
            "@/extensions/contentful/lib/locale.server": { getContentfulLocale: (context) => context.locale },
            "@/extensions/contentful/lib/load-entry.server": {
                loadContentfulEntry: async (args) => {
                    calls.push(args);
                    return content;
                },
            },
        });
        {
            await assert.rejects(
                route.loader({ request: request(search), context: {} }),
                (response) => response.status === 404 && response.headers.get("Cache-Control") === "private, no-store",
            );
        }
        assert.deepEqual(calls, []);
    });
}

test("preview locale follows storefront context and accepts cf_locale only after authorization", () => {
    const api = load("content-preview.server.ts", env);
    assert.deepEqual(json(api.getContentPreview(request("cf_locale=fr-FR"), "de-DE")), {
        enabled: false,
        locale: "de-DE",
    });
    assert.deepEqual(json(api.getContentPreview(request("cfpreview=private-secret"), "fr-FR")), {
        enabled: true,
        locale: "fr-FR",
    });
    assert.equal(api.getContentPreview(request("cfpreview=private-secret&cf_locale=de-DE"), "fr-FR").locale, "de-DE");
    assert.equal(api.authorizeContentPreview(request("")), false);
    assert.equal(api.authorizeContentPreview(request("cfpreview=private-secret")), true);
});

for (const [caseName, locale] of [
    ["undefined", undefined],
    ['""', ""],
    ['"*"', "*"],
]) {
    test(`preview locale follows storefront context and accepts cf_locale only after authorization: ${caseName}`, () => {
        const api = load("content-preview.server.ts", env);
        assert.deepEqual(json(api.getContentPreview(request("cf_locale=fr-FR"), "de-DE")), {
            enabled: false,
            locale: "de-DE",
        });
        assert.deepEqual(json(api.getContentPreview(request("cfpreview=private-secret"), "fr-FR")), {
            enabled: true,
            locale: "fr-FR",
        });
        assert.equal(
            api.getContentPreview(request("cfpreview=private-secret&cf_locale=de-DE"), "fr-FR").locale,
            "de-DE",
        );
        {
            assert.throws(
                () => api.getContentPreview(request(""), locale),
                (response) => response.status === 403,
            );
        }

        assert.equal(api.authorizeContentPreview(request("")), false);
        assert.equal(api.authorizeContentPreview(request("cfpreview=private-secret")), true);
    });
}

const {
    valid: validPreviewSettings,
    invalid: invalidPreviewOrigins,
} = require("../helpers/preview-settings-cases.cjs");
for (const { name, preferences, expected } of validPreviewSettings) {
    test(`MRT preview settings normalize ${name}`, () => {
        const api = load("preview-settings.server.ts");
        assert.deepEqual(json(api.resolveContentPreviewSettings({ ...preferences })), expected);
    });
}
for (const { name, origin } of invalidPreviewOrigins) {
    test(`MRT preview settings reject ${name}`, () => {
        const api = load("preview-settings.server.ts");
        assert.throws(() => api.resolveContentPreviewSettings({ contentfulPreviewEditorOrigin: origin }));
    });
}

function previewMiddlewareFixture() {
    const context = {};
    const reads = [];
    const api = load("content-preview.server.ts", env, {
        "@salesforce/storefront-next-runtime/data-store": {
            getSitePreferencesLazy: async (current) => {
                reads.push(current.preferences);
                return current.preferences ?? null;
            },
        },
    });
    return { api, context, reads };
}

for (const { name, preferences, expected } of [
    { name: "EU", preferences: { contentfulHost: "cdn.eu.contentful.com" }, expected: "https://app.eu.contentful.com" },
    {
        name: "custom",
        preferences: { contentfulPreviewEditorOrigin: "https://editor.custom.test:8443" },
        expected: "https://editor.custom.test:8443",
    },
]) {
    test(`preview middleware frames the ${name} editor after downstream preferences initialize`, async () => {
        const { api, context } = previewMiddlewareFixture();
        const response = await api.contentPreviewMiddleware(
            { request: request("cfpreview=private-secret"), context },
            async () => {
                context.preferences = { ...preferences };
                return new Response("draft");
            },
        );
        assert.equal(response.headers.get("Content-Security-Policy"), `frame-ancestors 'self' ${expected}`);
    });
    test(`preview middleware reads ${name} preferences only after downstream initialization`, async () => {
        const { api, context, reads } = previewMiddlewareFixture();
        await api.contentPreviewMiddleware({ request: request("cfpreview=private-secret"), context }, async () => {
            context.preferences = { ...preferences };
            return new Response("draft");
        });
        assert.deepEqual(reads, [preferences]);
    });
    test(`preview middleware frames thrown responses with the downstream ${name} editor`, async () => {
        const { api, context } = previewMiddlewareFixture();
        const failure = new Response("missing", { status: 404 });
        await assert.rejects(
            api.contentPreviewMiddleware({ request: request("cfpreview=private-secret"), context }, async () => {
                context.preferences = { ...preferences };
                throw failure;
            }),
            (error) => error.headers.get("Content-Security-Policy") === `frame-ancestors 'self' ${expected}`,
        );
    });
}

test("preview middleware preserves downstream exception identity", async () => {
    const { api, context } = previewMiddlewareFixture();
    const failure = new Error("downstream failure");
    await assert.rejects(
        api.contentPreviewMiddleware({ request: request("cfpreview=private-secret"), context }, async () => {
            throw failure;
        }),
        (error) => error === failure,
    );
});

test("preview middleware does not read settings for downstream exceptions", async () => {
    const { api, context, reads } = previewMiddlewareFixture();
    await api
        .contentPreviewMiddleware({ request: request("cfpreview=private-secret"), context }, async () => {
            throw new Error("downstream failure");
        })
        .catch(() => {});
    assert.deepEqual(reads, []);
});

test("preview middleware does not retry settings when their resolution fails", async () => {
    let reads = 0;
    const api = load("content-preview.server.ts", env, {
        "@salesforce/storefront-next-runtime/data-store": {
            getSitePreferencesLazy: async () => {
                reads++;
                throw new Error("data store unavailable");
            },
        },
    });
    await api
        .contentPreviewMiddleware(
            { request: request("cfpreview=private-secret"), context: {} },
            async () => new Response("draft"),
        )
        .catch(() => {});
    assert.equal(reads, 1);
});

for (const { name, editorOrigin, inspector } of [
    { name: "enabled inspector", editorOrigin: "https://one.test:8443", inspector: true },
    { name: "disabled inspector", editorOrigin: "https://two.test", inspector: false },
]) {
    test(`MRT preview resolves site settings with ${name}`, async () => {
        const api = load("content-preview.server.ts", env);
        const context = {
            preferences: { contentfulPreviewEditorOrigin: editorOrigin, contentfulPreviewInspector: inspector },
        };
        assert.deepEqual(json(await api.getContentPreviewSettings(context)), { editorOrigin, inspector });
    });
}

test("MRT preview settings reject an invalid synchronized origin", async () => {
    const api = load("content-preview.server.ts", env);
    await assert.rejects(
        api.getContentPreviewSettings({ preferences: { contentfulPreviewEditorOrigin: "http://bad" } }),
        (error) => error.status === 403,
    );
});

function previewRouteFixture(inspector) {
    const security = load("content-preview.server.ts", env);
    let loaded;
    const route = load("../routes/_empty.contentful-preview.tsx", env, {
        "react-router": { data: (value) => value, useLoaderData: () => loaded },
        "react/jsx-runtime": { jsx: (type, props) => ({ type, props }) },
        "@/components/contentful-content": { default: () => null },
        "@/components/content-preview-provider": { ContentPreviewProvider: () => null },
        "@/extensions/contentful/lib/content-preview.server": security,
        "@/extensions/contentful/lib/entry.server": load(
            "entry.server.ts",
            {},
            {
                "./props": load("props.ts"),
                "./mappings": load("mappings.ts"),
                "./diagnostics": { diagnosticErrorType: () => "Error" },
            },
        ),
        "@/extensions/contentful/lib/locale.server": { getContentfulLocale: () => "en-US" },
        "@/extensions/contentful/lib/load-entry.server": {
            loadContentfulEntry: async () => ({ renderer: "card", props: {} }),
        },
    });
    return {
        route,
        async invoke() {
            loaded = await route.loader({
                request: request(
                    "cfpreview=private-secret&entryId=entry&inspector=true&editorOrigin=https://attacker.test",
                ),
                context: {
                    preferences: {
                        contentfulPreviewInspector: inspector,
                        contentfulPreviewEditorOrigin: "https://editor.custom.test",
                    },
                },
            });
            return loaded;
        },
    };
}

for (const { name, inspector } of [
    { name: "enabled", inspector: true },
    { name: "disabled", inspector: false },
]) {
    test(`supplied preview route forwards ${name} site inspector setting despite query override`, async () => {
        const fixture = previewRouteFixture(inspector);
        await fixture.invoke();
        assert.equal(fixture.route.default().props.inspector, inspector);
    });
}

test("supplied preview route forwards the site editor origin despite query override", async () => {
    const fixture = previewRouteFixture(false);
    await fixture.invoke();
    assert.equal(fixture.route.default().props.targetOrigin, "https://editor.custom.test");
});

test("supplied preview route omits the access secret from returned data", async () => {
    const loaded = await previewRouteFixture(false).invoke();
    assert.equal(JSON.stringify(loaded).includes("private-secret"), false);
});

for (const { name, search } of [
    { name: "ordinary", search: "" },
    { name: "unauthorized", search: "cfpreview=wrong" },
]) {
    test(`preview middleware does not read settings for ${name} requests`, async () => {
        const { api, context, reads } = previewMiddlewareFixture();
        await api
            .contentPreviewMiddleware({ request: request(search), context }, async () => new Response("content"))
            .catch(() => {});
        assert.deepEqual(reads, []);
    });
}
