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
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    ext,
    quietLogger,
    load,
    json,
    entry,
    payload,
    config,
    mappings,
    fixtureMappings,
    configuredMappings,
    propsAdapter,
    client,
} = require("./helpers/entry.fixture.cjs");

for (const [caseName, value] of [
    ["null", null],
    ['""', ""],
    ['"../secret"', "../secret"],
    ['"id&token=x"', "id&token=x"],
    ["123", 123],
    ["[]", []],
    ["{}", {}],
    ['{ entryId: "entry1" }', { entryId: "entry1" }],
    ['{ entryId: "../secret" }', { entryId: "../secret" }],
    ['{ entryId: "id&token=x" }', { entryId: "id&token=x" }],
    ["{ entryId: 123 }", { entryId: 123 }],
]) {
    test(`selection validation prevents path/query injection and empty fetches: ${caseName}`, async () => {
        let calls = 0;
        const api = client(async () => {
            calls++;
        });
        {
            assert.equal(await api.fetchContentfulEntry(config, "secret", value, undefined, configuredMappings), null);
        }

        assert.equal(calls, 0);
    });
}

test("selected entry maps assets and models on every server fetch, and keeps token out of data", async () => {
    let calls = 0;
    const requests = [];
    const api = client(async (url, options) => {
        calls++;
        requests.push({
            id: url.searchParams.get("sys.id"),
            include: url.searchParams.get("include"),
            authorization: options.headers.Authorization,
        });
        const response = payload("entry1");
        response.items[0].fields.heading = `Revision ${calls}`;
        return { ok: true, json: async () => response };
    });
    const first = await api.fetchContentfulEntry(config, "secret", "entry1", undefined, configuredMappings);
    assert.equal(first.renderer, "Contentful.featurePanel");
    assert.equal(first.props.imageUrl, "//images.ctfassets.net/image.jpg");
    assert.equal(first.props.imageAlt, "Alt");
    assert.equal(JSON.stringify(first).includes("secret"), false);
    const second = await api.fetchContentfulEntry(config, "secret", "entry1", undefined, configuredMappings);
    assert.equal(first.props.heading, "Revision 1");
    assert.equal(second.props.heading, "Revision 2");
    assert.equal(calls, 2);
    assert.deepEqual(requests, Array(2).fill({ id: "entry1", include: "3", authorization: "Bearer secret" }));
});

test("reference depth controls each request and linked data across preference changes", async () => {
    const requests = [];
    const events = [];
    let requestFailure = () => {};
    const banner = entry("banner", "sectionPanel");
    banner.fields.ctaContent = { sys: { type: "Link", linkType: "Entry", id: "text" } };
    const api = client(async (url) => {
        const depth = Number(url.searchParams.get("include"));
        requests.push(depth);
        requestFailure();
        return {
            ok: true,
            json: async () => ({
                items: [banner],
                includes: { Entry: depth > 0 ? [entry("text", "textPanel")] : [] },
            }),
        };
    });
    const diagnostic = (event, metadata) => events.push({ event, metadata });
    const get = (depth) =>
        api.fetchContentfulEntry(
            config,
            "secret",
            "banner",
            diagnostic,
            mappings.parseMappings(fixtureMappings),
            depth,
        );
    const defaultData = await get(undefined);
    assert.equal(defaultData.regions[0].components.length, 1);
    const noLinks = await get(0);
    assert.equal(noLinks.regions[0].components.length, 0);
    assert.deepEqual(json(await get(0)), json(noLinks));
    const maximum = await get(10);
    assert.equal(maximum.regions[0].components.length, 1);
    assert.deepEqual(json(await get(10)), json(maximum));
    assert.deepEqual(json(await get(undefined)), json(defaultData));
    assert.deepEqual(requests, [3, 0, 0, 10, 10, 3]);
    assert.equal(events.filter((item) => item.event === "contentful.configuration.reference_depth_invalid").length, 0);
    assert.deepEqual(requests, [3, 0, 0, 10, 10, 3]);
    requestFailure = () => {
        throw new Error("upstream");
    };
    // Failed requests do not reuse content from a previous successful request.
    assert.equal(await get(4), null);
    assert.equal(requests.at(-1), 4);
    assert.equal(JSON.stringify(events).includes("secret"), false);
});

for (const [caseName, invalid] of [
    ["null", null],
    ['"6"', "6"],
    ['""', ""],
    ["-1", -1],
    ["11", 11],
    ["1.5", 1.5],
    ["NaN", NaN],
    ["Infinity", Infinity],
    ["{}", {}],
]) {
    test(`reference depth controls each request and linked data across preference changes: ${caseName}`, async () => {
        const requests = [];
        const events = [];
        const banner = entry("banner", "sectionPanel");
        banner.fields.ctaContent = { sys: { type: "Link", linkType: "Entry", id: "text" } };
        const api = client(async (url) => {
            const depth = Number(url.searchParams.get("include"));
            requests.push(depth);
            return {
                ok: true,
                json: async () => ({
                    items: [banner],
                    includes: { Entry: depth > 0 ? [entry("text", "textPanel")] : [] },
                }),
            };
        });
        const diagnostic = (event, metadata) => events.push({ event, metadata });
        const get = (depth) =>
            api.fetchContentfulEntry(
                config,
                "secret",
                "banner",
                diagnostic,
                mappings.parseMappings(fixtureMappings),
                depth,
            );
        const defaultData = await get(undefined);
        assert.equal(defaultData.regions[0].components.length, 1);
        const noLinks = await get(0);
        assert.equal(noLinks.regions[0].components.length, 0);
        assert.deepEqual(json(await get(0)), json(noLinks));
        const maximum = await get(10);
        assert.equal(maximum.regions[0].components.length, 1);
        assert.deepEqual(json(await get(10)), json(maximum));
        assert.deepEqual(json(await get(undefined)), json(defaultData));
        assert.deepEqual(requests, [3, 0, 0, 10, 10, 3]);
        {
            assert.deepEqual(json(await get(invalid)), json(defaultData));
        }

        assert.equal(
            events.filter((item) => item.event === "contentful.configuration.reference_depth_invalid").length,
            1,
        );
        assert.deepEqual(requests, [3, 0, 0, 10, 10, 3, 3]);
    });
}

test("previous success is never reused after a failure or deletion", async () => {
    const failed = async () => {
        throw new Error("upstream");
    };
    const responses = [
        async () => ({ ok: true, json: async () => payload("entry1") }),
        failed,
        async () => ({ ok: true, json: async () => ({ items: [] }) }),
        failed,
    ];
    const api = client(async () => responses.shift()());
    assert.ok(await api.fetchContentfulEntry(config, "secret", "entry1", undefined, configuredMappings));
    assert.equal(await api.fetchContentfulEntry(config, "secret", "entry1", undefined, configuredMappings), null);
    assert.equal(await api.fetchContentfulEntry(config, "secret", "entry1", undefined, configuredMappings), null);
    assert.equal(await api.fetchContentfulEntry(config, "secret", "entry1", undefined, configuredMappings), null);
});

for (const [caseName, item] of [
    ['entry("entry1", "unknown")', entry("entry1", "unknown")],
    ['entry("other")', entry("other")],
]) {
    test(`unsupported models and wrong entry IDs never reach React rendering: ${caseName}`, async () => {
        {
            const api = client(async () => ({ ok: true, json: async () => ({ items: [item] }) }));
            assert.equal(
                await api.fetchContentfulEntry(config, "secret", "entry1", undefined, configuredMappings),
                null,
            );
        }
    });
}

test("configured model and field names produce a deployed renderer block with linked image and unchanged body", () => {
    const configured = mappings.parseMappings({
        promo: {
            renderer: "Contentful.featurePanel",
            fields: { heading: "title", imageUrl: "heroImage.fields.file.url" },
        },
        article: {
            renderer: "Contentful.textPanel",
            fields: { heading: "title", body: "summary" },
        },
    });
    const assets = new Map([
        ["asset", { sys: { id: "asset" }, fields: { file: { url: "//images.ctfassets.net/a.jpg" } } }],
    ]);
    const hero = propsAdapter.adaptContentfulProps(
        {
            sys: { id: "one", contentType: { sys: { id: "promo" } } },
            fields: { title: "Mapped title", heroImage: { sys: { type: "Link", linkType: "Asset", id: "asset" } } },
        },
        assets,
        configured,
    );
    assert.equal(hero.renderer, "Contentful.featurePanel");
    assert.equal(hero.props.heading, "Mapped title");
    assert.equal(hero.props.imageUrl, "//images.ctfassets.net/a.jpg");
    const article = propsAdapter.adaptContentfulProps(
        {
            sys: { id: "two", contentType: { sys: { id: "article" } } },
            fields: { title: "Article", summary: "First\n\nSecond" },
        },
        assets,
        configured,
    );
    assert.equal(article.props.body, "First\n\nSecond");
    assert.equal(propsAdapter.adaptContentfulProps(entry("one"), assets, configured), null);
});

test("each fetch applies the supplied mapping and failures return no previous data", async () => {
    let calls = 0;
    let requestFailure = () => {};
    const api = client(async () => {
        calls++;
        requestFailure();
        return {
            ok: true,
            json: async () => ({
                items: [
                    {
                        sys: { id: "a", contentType: { sys: { id: "promo" } } },
                        fields: { title: "Old title", heading: "New title" },
                    },
                ],
            }),
        };
    });
    const oldMapping = mappings.parseMappings({
        promo: { renderer: "Contentful.featurePanel", fields: { heading: "title" } },
    });
    const newMapping = mappings.parseMappings({
        promo: { renderer: "Editorial.article", fields: { heading: "heading" }, defaults: { layout: "prose" } },
    });
    assert.equal(
        (await api.fetchContentfulEntry(config, "secret", "a", undefined, oldMapping)).props.heading,
        "Old title",
    );
    assert.equal(
        (await api.fetchContentfulEntry(config, "secret", "a", undefined, newMapping)).props.heading,
        "New title",
    );
    assert.equal(calls, 2);
    requestFailure = () => {
        throw new Error("offline");
    };
    assert.equal(await api.fetchContentfulEntry(config, "secret", "a", undefined, mappings.parseMappings({})), null);
});

test("MRT connection defaults require BM preferences and no public config", () => {
    const api = load(`${ext}lib/get-config.server.ts`, { process: { env: {} } });
    assert.deepEqual(json(api.getContentfulConfig({}, { enabled: false, locale: "en-US" })), {
        spaceId: "",
        environment: "master",
        host: "cdn.contentful.com",
        previewMode: false,
        locale: "en-US",
    });
    assert.equal(api.getContentfulToken(false), undefined);
});

test("MRT settings use BM preferences and resolve only secrets from env", () => {
    const api = load(`${ext}lib/get-config.server.ts`, {
        process: {
            env: {
                CONTENTFUL_SPACE_ID: "ignored-space",
                CONTENTFUL_ENVIRONMENT: "ignored-environment",
                CONTENTFUL_HOST: "ignored.invalid",
                CONTENTFUL_PREVIEW_HOST: "ignored.invalid",
                CONTENTFUL_PREVIEW_MODE: "true",
                CONTENTFUL_LOCALE: "ignored",
                CONTENTFUL_CDA_TOKEN: " delivery-secret ",
                CONTENTFUL_PREVIEW_TOKEN: " preview-secret ",
            },
        },
    });
    const preferences = {
        contentfulSpaceId: " space ",
        contentfulEnvironment: " staging ",
        contentfulHost: "cdn.eu.contentful.com",
        contentfulPreviewHost: "preview.eu.contentful.com",
        contentfulFetchRetries: 0,
        contentfulFetchTimeoutMs: 1500,
        contentfulCdaToken: "masked-bm-password",
        contentfulPreviewToken: "masked-bm-password",
    };
    assert.deepEqual(json(api.getContentfulConfig(preferences, { enabled: false, locale: "fr-FR" })), {
        spaceId: "space",
        environment: "staging",
        host: "cdn.eu.contentful.com",
        previewMode: false,
        locale: "fr-FR",
        fetchRetries: 0,
        fetchTimeoutMs: 1500,
    });
    const preview = api.getContentfulConfig(preferences, { enabled: true, locale: "de-DE" });
    assert.equal(preview.host, "preview.eu.contentful.com");
    assert.equal(preview.locale, "de-DE");
    assert.equal(preview.previewMode, true);
    assert.doesNotMatch(JSON.stringify(preview), /secret|password/);
    assert.equal(api.getContentfulToken(true), "preview-secret");
    assert.equal(api.getContentfulToken(false), "delivery-secret");
    assert.equal(
        api.getContentfulConfig({ contentfulSpaceId: "other" }, { enabled: false, locale: "de-DE" }).spaceId,
        "other",
    );
    assert.equal(api.getContentfulConfig({}, { enabled: false, locale: "en-US" }).spaceId, "");
    const deliveryOnly = load(`${ext}lib/get-config.server.ts`, {
        process: { env: { CONTENTFUL_CDA_TOKEN: "delivery" } },
    });
    assert.equal(deliveryOnly.getContentfulToken(true), undefined);
});

for (const [caseName, locale] of [
    ["undefined", undefined],
    ['""', ""],
    ['"*"', "*"],
]) {
    test(`MRT settings use BM preferences and resolve only secrets from env: ${caseName}`, () => {
        const api = load(`${ext}lib/get-config.server.ts`, {
            process: {
                env: {
                    CONTENTFUL_SPACE_ID: "ignored-space",
                    CONTENTFUL_ENVIRONMENT: "ignored-environment",
                    CONTENTFUL_HOST: "ignored.invalid",
                    CONTENTFUL_PREVIEW_HOST: "ignored.invalid",
                    CONTENTFUL_PREVIEW_MODE: "true",
                    CONTENTFUL_LOCALE: "ignored",
                    CONTENTFUL_CDA_TOKEN: " delivery-secret ",
                    CONTENTFUL_PREVIEW_TOKEN: " preview-secret ",
                },
            },
        });
        const preferences = {
            contentfulSpaceId: " space ",
            contentfulEnvironment: " staging ",
            contentfulHost: "cdn.eu.contentful.com",
            contentfulPreviewHost: "preview.eu.contentful.com",
            contentfulFetchRetries: 0,
            contentfulFetchTimeoutMs: 1500,
            contentfulCdaToken: "masked-bm-password",
            contentfulPreviewToken: "masked-bm-password",
        };
        assert.deepEqual(json(api.getContentfulConfig(preferences, { enabled: false, locale: "fr-FR" })), {
            spaceId: "space",
            environment: "staging",
            host: "cdn.eu.contentful.com",
            previewMode: false,
            locale: "fr-FR",
            fetchRetries: 0,
            fetchTimeoutMs: 1500,
        });
        const preview = api.getContentfulConfig(preferences, { enabled: true, locale: "de-DE" });
        assert.equal(preview.host, "preview.eu.contentful.com");
        assert.equal(preview.locale, "de-DE");
        assert.equal(preview.previewMode, true);
        assert.doesNotMatch(JSON.stringify(preview), /secret|password/);
        assert.equal(api.getContentfulToken(true), "preview-secret");
        assert.equal(api.getContentfulToken(false), "delivery-secret");
        assert.equal(
            api.getContentfulConfig({ contentfulSpaceId: "other" }, { enabled: false, locale: "de-DE" }).spaceId,
            "other",
        );
        assert.equal(api.getContentfulConfig({}, { enabled: false, locale: "en-US" }).spaceId, "");
        {
            assert.throws(() => api.getContentfulConfig({}, { enabled: false, locale }), /storefront locale/);
        }
    });
}

test("MRT loader uses storefront mappings when site preferences are unavailable", async () => {
    const requests = [];
    const data = { renderer: "Contentful.textPanel", props: {} };
    const loader = load(
        "storefront-next/src/components/contentful-content/loaders.server.ts",
        {},
        {
            "@/extensions/contentful/lib/renderer-registry": {
                contentfulRendererRegistry: {
                    has: () => true,
                    hasLoaders: () => false,
                    loadAndRegister: async () => {},
                },
            },
            "@salesforce/storefront-next-runtime/data-store": { getSitePreferencesLazy: async () => null },
            "@/extensions/contentful/lib/mappings": mappings,
            "@/lib/logger.server": { getLogger: () => quietLogger },
            "@/extensions/contentful/lib/get-config.server": {
                getContentfulConfig: () => config,
                getContentfulToken: () => "secret",
            },
            "@/extensions/contentful/lib/entry.server": {
                fetchContentfulEntry: async (c, token, id, diagnostic, resolved, referenceDepth) => {
                    requests.push({ referenceDepth, resolved: json(resolved) });
                    return data;
                },
            },
        },
    );
    assert.equal(
        await loader.loadContentfulContent({
            context: {},
            componentData: { data: { contentfulEntry: { entryId: "text" } } },
        }),
        data,
    );
    assert.deepEqual(requests, [
        { referenceDepth: undefined, resolved: json(mappings.parseMappings(fixtureMappings)) },
    ]);
});

test("route API and Page Designer share mapping and request context and each fetch content", async () => {
    const requestContext = {};
    let fetches = 0;
    const requests = [];
    const contexts = [];
    let preferenceReads = 0;
    const events = [];
    const imports = [];
    const logger = Object.fromEntries(
        ["error", "warn", "info", "debug"].map((level) => [
            level,
            (event, metadata) => events.push({ event, metadata }),
        ]),
    );
    const api = client(async (url, options) => {
        fetches++;
        requests.push({
            id: url.searchParams.get("sys.id"),
            include: url.searchParams.get("include"),
            authorization: options.headers.Authorization,
        });
        return {
            ok: true,
            json: async () => ({
                items: [
                    {
                        sys: { id: "page", contentType: { sys: { id: "pageModel" } } },
                        fields: { title: "A page", text: "Page body" },
                    },
                ],
            }),
        };
    });
    const dependencies = {
        "@/extensions/contentful/lib/model-mappings.server": {
            contentfulModelMappings: mappings.parseMappings({
                pageModel: { renderer: "Contentful.textPanel", fields: { heading: "title", body: "text" } },
            }),
        },
        "@/lib/logger.server": {
            getLogger: (context) => {
                contexts.push(context);
                return logger;
            },
        },
        "@salesforce/storefront-next-runtime/data-store": {
            getSitePreferencesLazy: async (context) => {
                contexts.push(context);
                preferenceReads++;
                return {
                    contentfulContentMappings: JSON.stringify({
                        pageModel: {
                            renderer: "Contentful.textPanel",
                            fields: { heading: "title", body: "text" },
                        },
                    }),
                    contentfulReferenceDepth: 4,
                };
            },
        },
        "@/extensions/contentful/lib/get-config.server": {
            getContentfulConfig: () => config,
            getContentfulToken: () => "route-secret",
        },
        "@/extensions/contentful/lib/mappings": mappings,
        "@/extensions/contentful/lib/entry.server": api,
        "@/extensions/contentful/lib/renderer-registry": {
            contentfulRendererRegistry: {
                has: (id) => id === "Contentful.textPanel",
                hasLoaders: () => false,
                loadAndRegister: async (id) => imports.push(id),
            },
        },
    };
    const helper = load(`${ext}lib/load-entry.server.ts`, {}, dependencies);
    const adapter = load(
        "storefront-next/src/components/contentful-content/loaders.server.ts",
        {},
        {
            ...dependencies,
            "@/extensions/contentful/lib/load-entry.server": helper,
        },
    );
    assert.equal(fetches, 0);
    assert.equal(preferenceReads, 0);
    const routeData = await helper.loadContentfulEntry({ entryId: "page", context: requestContext });
    const pdData = await adapter.loadContentfulContent({
        componentData: { data: { contentfulEntry: { entryId: "page" } } },
        context: requestContext,
    });
    assert.deepEqual(json(routeData), json(pdData));
    assert.deepEqual(json(routeData), {
        renderer: "Contentful.textPanel",
        props: { heading: "A page", body: "Page body" },
    });
    assert.equal(fetches, 2);
    assert.equal(preferenceReads, 2);
    assert.deepEqual(requests, Array(2).fill({ id: "page", include: "4", authorization: "Bearer route-secret" }));
    assert.equal(contexts.length, 4);
    assert.ok(contexts.every((context) => context === requestContext));
    assert.deepEqual(imports, ["Contentful.textPanel", "Contentful.textPanel"]);
    assert.equal(JSON.stringify({ routeData, events }).includes("route-secret"), false);
    assert.equal(JSON.stringify(events).includes("id?secret=token"), false);
});

for (const [caseName, entryId] of [
    ["null", null],
    ["7", 7],
    ["{}", {}],
    ['{ entryId: "page" }', { entryId: "page" }],
    ['""', ""],
    ['"../page"', "../page"],
    ['"id?secret=token"', "id?secret=token"],
    ["current-directory token", "."],
    ["parent-directory token", ".."],
]) {
    test(`route API and Page Designer share mapping and request context and each fetch content: ${caseName}`, async () => {
        const requestContext = {};
        let fetches = 0;
        const requests = [];
        const contexts = [];
        let preferenceReads = 0;
        const events = [];
        const imports = [];
        const logger = Object.fromEntries(
            ["error", "warn", "info", "debug"].map((level) => [
                level,
                (event, metadata) => events.push({ event, metadata }),
            ]),
        );
        const api = client(async (url, options) => {
            fetches++;
            requests.push({
                id: url.searchParams.get("sys.id"),
                include: url.searchParams.get("include"),
                authorization: options.headers.Authorization,
            });
            return {
                ok: true,
                json: async () => ({
                    items: [
                        {
                            sys: { id: "page", contentType: { sys: { id: "pageModel" } } },
                            fields: { title: "A page", text: "Page body" },
                        },
                    ],
                }),
            };
        });
        const dependencies = {
            "@/extensions/contentful/lib/model-mappings.server": {
                contentfulModelMappings: mappings.parseMappings({
                    pageModel: { renderer: "Contentful.textPanel", fields: { heading: "title", body: "text" } },
                }),
            },
            "@/lib/logger.server": {
                getLogger: (context) => {
                    contexts.push(context);
                    return logger;
                },
            },
            "@salesforce/storefront-next-runtime/data-store": {
                getSitePreferencesLazy: async (context) => {
                    contexts.push(context);
                    preferenceReads++;
                    return {
                        contentfulContentMappings: JSON.stringify({
                            pageModel: {
                                renderer: "Contentful.textPanel",
                                fields: { heading: "title", body: "text" },
                            },
                        }),
                        contentfulReferenceDepth: 4,
                    };
                },
            },
            "@/extensions/contentful/lib/get-config.server": {
                getContentfulConfig: () => config,
                getContentfulToken: () => "route-secret",
            },
            "@/extensions/contentful/lib/mappings": mappings,
            "@/extensions/contentful/lib/entry.server": api,
            "@/extensions/contentful/lib/renderer-registry": {
                contentfulRendererRegistry: {
                    has: (id) => id === "Contentful.textPanel",
                    hasLoaders: () => false,
                    loadAndRegister: async (id) => imports.push(id),
                },
            },
        };
        const helper = load(`${ext}lib/load-entry.server.ts`, {}, dependencies);
        {
            assert.equal(await helper.loadContentfulEntry({ entryId, context: requestContext }), null);
        }

        assert.equal(fetches, 0);
        assert.equal(preferenceReads, 0);
        assert.deepEqual(requests, []);
        assert.equal(contexts.length, 1);
        assert.equal(contexts[0], requestContext);
        assert.equal(JSON.stringify(events).includes("id?secret=token"), false);
    });
}

test("route API returns null for unavailable content and unsafe renderers, without importing them", async () => {
    let data = null;
    let registered = true;
    let hasLoaders = false;
    let imports = 0;
    const helper = load(
        `${ext}lib/load-entry.server.ts`,
        {},
        {
            "@/lib/logger.server": { getLogger: () => quietLogger },
            "@salesforce/storefront-next-runtime/data-store": { getSitePreferencesLazy: async () => ({}) },
            "@/extensions/contentful/lib/get-config.server": {
                getContentfulConfig: () => config,
                getContentfulToken: () => "secret",
            },
            "@/extensions/contentful/lib/mappings": mappings,
            "@/extensions/contentful/lib/entry.server": { fetchContentfulEntry: async () => data },
            "@/extensions/contentful/lib/renderer-registry": {
                contentfulRendererRegistry: {
                    has: () => registered,
                    hasLoaders: () => hasLoaders,
                    loadAndRegister: async () => {
                        imports++;
                    },
                },
            },
        },
    );
    const args = { entryId: "page", context: {} };
    assert.equal(await helper.loadContentfulEntry(args), null);
    data = { renderer: "Content.contentfulContent", props: {} };
    assert.equal(await helper.loadContentfulEntry(args), null);
    data = { renderer: "Contentful.textPanel", props: {} };
    registered = false;
    assert.equal(await helper.loadContentfulEntry(args), null);
    registered = true;
    hasLoaders = true;
    assert.equal(await helper.loadContentfulEntry(args), null);
    assert.equal(imports, 0);
    hasLoaders = false;
    assert.equal(await helper.loadContentfulEntry(args), data);
    assert.equal(imports, 1);
});

test("entry loaders use current-site BM settings server-side and never serialize configuration", async () => {
    const env = {
        CONTENTFUL_CDA_TOKEN: "mrt-token",
        CONTENTFUL_PREVIEW_TOKEN: "draft-token",
        CONTENTFUL_PREVIEW_SECRET: "access-secret",
    };
    const globals = { process: { env } };
    const settings = load(`${ext}lib/get-config.server.ts`, globals);
    const requests = [];
    let preferenceReads = 0;
    const helper = load(`${ext}lib/load-entry.server.ts`, globals, {
        "@/lib/logger.server": { getLogger: () => quietLogger },
        "@salesforce/storefront-next-runtime/data-store": {
            getSitePreferencesLazy: async (context) => {
                preferenceReads++;
                return context.preferences;
            },
        },
        "@/extensions/contentful/lib/get-config.server": settings,
        "@/extensions/contentful/lib/entry.server": {
            fetchContentfulEntry: async (config, token, id) => {
                requests.push({ config, token, id });
                return { renderer: "Contentful.featurePanel", props: { heading: "Safe content" } };
            },
        },
        "@/extensions/contentful/lib/renderer-registry": {
            contentfulRendererRegistry: { has: () => true, hasLoaders: () => false, loadAndRegister: async () => {} },
        },
    });
    const context = {
        locale: "fr-FR",
        preferences: {
            contentfulSpaceId: "site-a",
            contentfulEnvironment: "environment-a",
            contentfulHost: "cdn.eu.contentful.com",
            contentfulFetchRetries: 0,
            contentfulFetchTimeoutMs: 2000,
            contentfulCdaToken: "masked-password",
        },
    };
    const first = await helper.loadContentfulEntry({ entryId: "entry", context });
    assert.equal(requests[0].config.spaceId, "site-a");
    assert.equal(requests[0].config.previewMode, false);
    assert.equal(requests[0].config.host, "cdn.eu.contentful.com");
    assert.equal(requests[0].config.locale, "fr-FR");
    assert.equal(requests[0].config.fetchRetries, 0);
    assert.equal(requests[0].config.fetchTimeoutMs, 2000);
    assert.equal(requests[0].token, "mrt-token");
    const preview = await helper.loadContentfulEntry({
        entryId: "entry",
        context,
        request: new Request("https://store.example/contentful-preview?cfpreview=access-secret"),
    });
    assert.equal(requests[1].config.previewMode, true);
    assert.equal(requests[1].config.host, "preview.eu.contentful.com");
    assert.equal(requests[1].config.locale, "fr-FR");
    assert.equal(requests[1].token, "draft-token");
    context.preferences = { contentfulSpaceId: "site-b" };
    context.locale = "de-DE";
    const second = await helper.loadContentfulEntry({ entryId: "entry", context });
    assert.equal(requests[2].config.spaceId, "site-b");
    assert.equal(requests[2].config.locale, "de-DE");
    assert.equal(requests[2].config.host, "cdn.contentful.com");
    assert.doesNotMatch(
        JSON.stringify({ first, second, preview }),
        /mrt-token|draft-token|access-secret|site-a|site-b|environment-a|masked-password|fetchRetries/,
    );
    context.locale = "default";
    context.get = () => ({ site: { defaultLocale: "en-US" } });
    await helper.loadContentfulEntry({ entryId: "entry", context });
    assert.equal(requests[3].config.locale, "en-US");
    await assert.rejects(
        helper.loadContentfulEntry({
            entryId: "entry",
            context,
            request: new Request("https://store.example/?cfpreview=wrong"),
        }),
        (response) => response.status === 403,
    );
    assert.equal(preferenceReads, 4);
});

test("MRT configuration accepts custom Delivery and Preview endpoints without a domain allowlist", () => {
    const api = load(`${ext}lib/get-config.server.ts`, { process: { env: {} } });
    const preferences = {
        contentfulSpaceId: "space",
        contentfulHost: " delivery.example.test ",
        contentfulPreviewHost: " preview.example.test ",
    };
    assert.equal(
        api.getContentfulConfig(preferences, { enabled: false, locale: "fr-FR" }).host,
        "delivery.example.test",
    );
    assert.equal(api.getContentfulConfig(preferences, { enabled: true, locale: "en-US" }).host, "preview.example.test");
});
