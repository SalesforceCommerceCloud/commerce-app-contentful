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
const fs = require("node:fs");
const path = require("node:path");
const {
    repositoryRoot,
    ext,
    load,
    json,
    entry,
    config,
    mappings,
    shippedMappings,
    fixtureMappings,
    configuredMappings,
    propsAdapter,
    client,
} = require("./helpers/entry.fixture.cjs");

test("MRT validates explicit mappings and disabled models", () => {
    assert.deepEqual(json(mappings.parseMappings("{}")), {});
});

for (const [caseName, raw] of [
    ["shippedMappings", shippedMappings],
    ['"{}"', "{}"],
    [
        '{ promotionalHero: { renderer: "Contentful.featurePanel", fields: { heading: "title", image: "heroImage" }, }, }',
        {
            promotionalHero: {
                renderer: "Contentful.featurePanel",
                fields: { heading: "title", image: "heroImage" },
            },
        },
    ],
]) {
    test(`MRT validates explicit mappings and disabled models: ${caseName}`, () => {
        {
            assert.equal(typeof mappings.parseMappings(raw), "object");
        }

        assert.deepEqual(json(mappings.parseMappings("{}")), {});
    });
}

for (const [caseName, raw] of [
    ['"invalid-json"', "invalid-json"],
    ['"[]"', "[]"],
    ['{ x: { renderer: "arbitraryModule" } }', { x: { renderer: "arbitraryModule" } }],
    [
        '{ x: { renderer: "Contentful.featurePanel", fields: { onClick: "title" } } }',
        { x: { renderer: "Contentful.featurePanel", fields: { onClick: "title" } } },
    ],
    ['{ x: { renderer: "Content.contentfulContent" } }', { x: { renderer: "Content.contentfulContent" } }],
    [
        '{ x: { renderer: "Content.card", defaults: { dangerouslySetInnerHTML: { __html: "unsafe" } } } }',
        { x: { renderer: "Content.card", defaults: { dangerouslySetInnerHTML: { __html: "unsafe" } } } },
    ],
    [
        '{ x: { renderer: "Content.card", fields: { data: "title" } } }',
        { x: { renderer: "Content.card", fields: { data: "title" } } },
    ],
    [
        '{ x: { renderer: "Contentful.featurePanel", fields: { heading: "../title" } } }',
        { x: { renderer: "Contentful.featurePanel", fields: { heading: "../title" } } },
    ],
    [
        '{ x: { renderer: "Content.card", fields: { image: { field: "asset" } } } }',
        { x: { renderer: "Content.card", fields: { image: { field: "asset" } } } },
    ],
    ...[
        "image..fields",
        "image.__proto__.url",
        "image.constructor.name",
        "image.prototype.url",
        "image.fields[0]",
        Array(17).fill("field").join("."),
    ].map((path) => [`unsafe field path ${path}`, { x: { renderer: "Content.card", fields: { value: path } } }]),
    [
        '{ x: { renderer: "Contentful.featurePanel", fields: { heading: "__proto__" } } }',
        { x: { renderer: "Contentful.featurePanel", fields: { heading: "__proto__" } } },
    ],
    [
        '{ x: { renderer: "Contentful.featurePanel", extra: true } }',
        { x: { renderer: "Contentful.featurePanel", extra: true } },
    ],
]) {
    test(`MRT validates explicit mappings and disabled models: ${caseName}`, () => {
        assert.deepEqual(json(mappings.parseMappings("{}")), {});
        {
            assert.throws(() => mappings.parseMappings(raw));
        }
    });
}

test("arbitrary registered IDs and literal defaults remain storefront configuration", () => {
    const raw = {
        editorialModel: {
            renderer: "Editorial.customArticle",
            labelField: "name",
            fields: {
                title: "headline",
                published: "enabled",
                scores: "ratings",
            },
            defaults: { layout: "prose", published: true, missing: { nested: ["literal", false] } },
        },
    };
    const parsed = mappings.parseMappings(raw);
    const result = propsAdapter.adaptContentfulProps(
        {
            sys: { id: "one", contentType: { sys: { id: "editorialModel" } } },
            fields: { headline: "Custom title", enabled: false, ratings: [0, 2], extra: "not exposed" },
        },
        new Map(),
        parsed,
    );
    assert.equal(result.renderer, "Editorial.customArticle");
    assert.deepEqual(json(result.props), {
        layout: "prose",
        published: false,
        missing: { nested: ["literal", false] },
        title: "Custom title",
        scores: [0, 2],
    });
    const nullResult = propsAdapter.adaptContentfulProps(
        { sys: { contentType: { sys: { id: "editorialModel" } } }, fields: { enabled: null } },
        new Map(),
        parsed,
    );
    assert.equal(nullResult.props.published, null);
});

test("mapped JSON objects and object arrays pass through without recursive link expansion", () => {
    const configured = mappings.parseMappings({
        x: {
            renderer: "Content.custom",
            fields: {
                image: "image",
                document: "body",
                cards: "cards",
                file: "image.fields.file",
            },
        },
    });
    const image = { sys: { type: "Link", linkType: "Asset", id: "asset" } };
    const document = {
        nodeType: "document",
        data: {},
        content: [
            {
                nodeType: "embedded-entry-block",
                data: { target: { sys: { type: "Link", linkType: "Entry", id: "other" } } },
                content: [],
            },
        ],
    };
    const cards = [{ title: "Card", image, options: { enabled: true, values: [null, 2, false] } }];
    const file = { url: "//images.ctfassets.net/image.jpg", details: { image: { width: 640, height: 480 } } };
    const item = { sys: { contentType: { sys: { id: "x" } } }, fields: { image, body: document, cards } };
    const assets = new Map([["asset", { sys: { id: "asset" }, fields: { file } }]]);
    const entries = new Map([["other", { sys: { id: "other" }, fields: { title: "Referenced entry" } }]]);
    const result = propsAdapter.adaptContentfulProps(item, assets, configured, entries);
    assert.equal(result.props.image, image);
    assert.equal(result.props.document, document);
    assert.equal(result.props.cards, cards);
    assert.equal(result.props.file, file);
    assert.deepEqual(JSON.parse(JSON.stringify(result.props)), { image, document, cards, file });
});

test("mapped values reject non-JSON data and cycles while allowing repeated object references", () => {
    const configured = mappings.parseMappings({ x: { renderer: "Content.custom", fields: { value: "value" } } });
    const cycle = {};
    cycle.self = cycle;
    const shared = { text: "Reusable" };
    const value = [shared, shared];
    assert.equal(
        propsAdapter.adaptContentfulProps(
            { sys: { contentType: { sys: { id: "x" } } }, fields: { value } },
            new Map(),
            configured,
        ).props.value,
        value,
    );
});

for (const [caseName, value] of [
    ["{ nested: undefined }", { nested: undefined }],
    ["{ nested: () => {} }", { nested: () => {} }],
    ["{ nested: Infinity }", { nested: Infinity }],
    ["[NaN]", [NaN]],
    ["{ nested: 1n }", { nested: 1n }],
    [
        "cycle",
        (() => {
            const value = {};
            value.self = value;
            return value;
        })(),
    ],
]) {
    test(`mapped values reject non-JSON data and cycles while allowing repeated object references: ${caseName}`, () => {
        const configured = mappings.parseMappings({ x: { renderer: "Content.custom", fields: { value: "value" } } });
        const cycle = {};
        cycle.self = cycle;
        {
            assert.throws(
                () =>
                    propsAdapter.adaptContentfulProps(
                        { sys: { contentType: { sys: { id: "x" } } }, fields: { value } },
                        new Map(),
                        configured,
                    ),
                /JSON value/,
            );
        }
    });
}

test("documented default mapping JSON matches the storefront defaults", () => {
    const readme = fs.readFileSync(path.join(repositoryRoot, "docs/included-content-models.md"), "utf8");
    const section = readme.slice(readme.indexOf("## Starter mappings"));
    const example = JSON.parse(section.match(/```json\n([\s\S]*?)\n```/)[1]);
    assert.deepEqual(json(mappings.parseMappings(example)), json(mappings.parseMappings(shippedMappings)));
    assert.deepEqual(
        Object.values(example).map((value) => value.renderer),
        [
            "Contentful.aboutUsPage",
            "Contentful.aboutUsCard",
            "Contentful.aboutUsGrid",
            "Contentful.homePage",
            "Contentful.homeHeroCarousel",
            "Contentful.homeHeroSlide",
            "Contentful.homeProducts",
            "Contentful.homeCategories",
            "Contentful.homeCardGrid",
            "Contentful.homeCard",
            "Contentful.homeText",
        ],
    );
});

test("nested mappings resolve entries, assets, objects and array elements from one API response", async () => {
    const link = (linkType, id) => ({ sys: { type: "Link", linkType, id } });
    const raw = {
        article: {
            renderer: "Contentful.sectionPanel",
            fields: {
                heading: "author.fields.name",
                imageUrl: "author.fields.image.fields.file.url",
                imageAlt: "images.0.fields.description",
                body: "copy.summary",
                selfTitle: "related.fields.title",
                width: "author.fields.image.fields.file.details.image.width",
            },
        },
    };
    const parsed = mappings.parseMappings(raw);
    let calls = 0;
    const requests = [];
    const api = client(async (url) => {
        calls++;
        requests.push({ entries: url.pathname.endsWith("/entries"), include: url.searchParams.get("include") });
        return {
            ok: true,
            json: async () => ({
                items: [
                    {
                        sys: { id: "article1", contentType: { sys: { id: "article" } } },
                        fields: {
                            title: "Main title",
                            author: link("Entry", "author1"),
                            images: [link("Asset", "asset1")],
                            copy: { summary: "Nested copy" },
                            related: link("Entry", "article1"),
                        },
                    },
                ],
                includes: {
                    Entry: [{ sys: { id: "author1" }, fields: { name: "Author", image: link("Asset", "asset1") } }],
                    Asset: [
                        {
                            sys: { id: "asset1" },
                            fields: {
                                description: "Authored alt",
                                file: {
                                    url: "//images.ctfassets.net/nested.jpg",
                                    details: { image: { width: 640 } },
                                },
                            },
                        },
                    ],
                },
            }),
        };
    });
    const data = await api.fetchContentfulEntry(config, "secret", "article1", undefined, parsed);
    assert.deepEqual(json(data.props), {
        heading: "Author",
        imageUrl: "//images.ctfassets.net/nested.jpg",
        imageAlt: "Authored alt",
        body: "Nested copy",
        selfTitle: "Main title",
        width: 640,
    });
    assert.equal(calls, 1);
    assert.deepEqual(requests, [{ entries: true, include: "3" }]);
});

test("missing nested values and unresolved links retain defaults without an implicit alt fallback", () => {
    const parsed = mappings.parseMappings({
        article: {
            renderer: "Contentful.sectionPanel",
            fields: {
                imageAlt: "image.fields.description",
                imageUrl: "missing.fields.file.url",
                body: "copy.summary",
                heading: "nested.heading",
                nullable: "copy.empty",
            },
            defaults: {
                imageAlt: "Explicit fallback",
                imageUrl: "default.jpg",
                body: "Default",
                heading: "Default",
                nullable: true,
            },
        },
    });
    const item = {
        sys: { id: "a", contentType: { sys: { id: "article" } } },
        fields: {
            image: { sys: { type: "Link", linkType: "Asset", id: "asset" } },
            missing: { sys: { type: "Link", linkType: "Asset", id: "missing" } },
            copy: { empty: null },
            nested: null,
        },
    };
    const assets = new Map([["asset", { sys: { id: "asset" }, fields: { title: "Not alt text" } }]]);
    assert.deepEqual(json(propsAdapter.adaptContentfulProps(item, assets, parsed).props), {
        imageAlt: "Explicit fallback",
        imageUrl: "default.jpg",
        body: "Default",
        heading: "Default",
        nullable: null,
    });
});

test("nested paths support already-resolved resources and ignore inherited properties", () => {
    const parsed = mappings.parseMappings({
        article: {
            renderer: "Contentful.featurePanel",
            fields: {
                imageUrl: "image.fields.file.url",
                heading: "copy.heading",
            },
            defaults: { heading: "Default" },
        },
    });
    const item = {
        sys: { contentType: { sys: { id: "article" } } },
        fields: {
            image: { fields: { file: { url: "https://images.ctfassets.net/resolved.jpg" } } },
            copy: Object.create({ heading: "Inherited" }),
        },
    };
    assert.deepEqual(json(propsAdapter.adaptContentfulProps(item, new Map(), parsed).props), {
        heading: "Default",
        imageUrl: "https://images.ctfassets.net/resolved.jpg",
    });
});

test("region mappings compose ordered nested CTA references in one server request", async () => {
    const link = (id) => ({ sys: { type: "Link", linkType: "Entry", id } });
    const banner = entry("banner", "sectionPanel");
    banner.fields.ctaContent = [link("text"), link("nested"), link("text"), link("absent"), link("unknown")];
    const nested = entry("nested", "sectionPanel");
    nested.fields.ctaContent = link("banner"); // Cycle must not remove valid siblings.
    const text = entry("text", "textPanel");
    text.fields.body = "CTA copy";
    const events = [];
    let requests = 0;
    const includes = [];
    const api = client(async (url) => {
        requests++;
        includes.push(url.searchParams.get("include"));
        return {
            ok: true,
            json: async () => ({
                items: [banner],
                includes: { Entry: [text, nested, entry("unknown", "unmapped")] },
            }),
        };
    });
    const data = await api.fetchContentfulEntry(
        config,
        "secret",
        "banner",
        (event, metadata) => events.push({ event, metadata }),
        configuredMappings,
    );
    assert.deepEqual(json(data.regions[0].components.map((node) => node.renderer)), [
        "Contentful.textPanel",
        "Contentful.sectionPanel",
        "Contentful.textPanel",
    ]);
    assert.equal(data.regions[0].components[0].props.body, "CTA copy");
    assert.equal(data.regions[0].components[1].regions[0].components.length, 0);
    assert.ok(events.some((item) => item.event === "contentful.region.reference_missing"));
    assert.ok(events.some((item) => item.metadata?.reason === "cycle"));
    assert.deepEqual(
        json(await api.fetchContentfulEntry(config, "secret", "banner", undefined, configuredMappings)),
        json(data),
    );
    assert.equal(requests, 2);
    assert.deepEqual(includes, ["3", "3"]);
    const tree = load(`${ext}lib/component-tree.ts`);
    const first = tree.createContentfulComponentTree(data, "owner1");
    const second = tree.createContentfulComponentTree(data, "owner2");
    assert.notEqual(first.id, second.id);
    assert.notEqual(first.regions[0].components[0].id, first.regions[0].components[2].id);
    assert.equal(first.regions[0].components[0].data.body, "CTA copy");
    assert.equal(data.id, undefined); // Authored occurrence identities are separate from fetched data.
});

test("region parser rejects unsafe paths and tree expansion bounds depth and occurrences", () => {
    const entries = new Map();
    for (let i = 0; i < 11; i++) {
        const node = entry(`b${i}`, "sectionPanel");
        node.fields.ctaContent = { sys: { type: "Link", linkType: "Entry", id: `b${i + 1}` } };
        entries.set(node.sys.id, node);
    }
    const events = [];
    const data = propsAdapter.adaptContentfulProps(
        entries.get("b0"),
        new Map(),
        mappings.parseMappings(fixtureMappings),
        entries,
        (event, metadata) => events.push({ event, metadata }),
    );
    let last = data,
        count = 1;
    while (last.regions[0].components.length) {
        last = last.regions[0].components[0];
        count++;
    }
    assert.equal(count, 9);
    assert.ok(events.some((item) => item.metadata?.reason === "depth_limit"));
    entries.get("b0").fields.ctaContent = Array.from({ length: 110 }, () => ({
        sys: { type: "Link", linkType: "Entry", id: "text" },
    }));
    entries.set("text", entry("text", "textPanel"));
    const bounded = propsAdapter.adaptContentfulProps(
        entries.get("b0"),
        new Map(),
        mappings.parseMappings(fixtureMappings),
        entries,
    );
    assert.equal(bounded.regions[0].components.length, 99);
});

for (const [caseName, regions] of [
    ["[]", []],
    ['{ __proto__: null, cta: "items.__proto__.target" }', { __proto__: null, cta: "items.__proto__.target" }],
    ['{ cta: "" }', { cta: "" }],
    ["{ cta: {} }", { cta: {} }],
    [
        "Object.fromEntries(Array.from({ length: 21 }, (_, i) => ['r${i}', \"items\"]))",
        Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`r${i}`, "items"])),
    ],
]) {
    test(`region parser rejects unsafe paths and tree expansion bounds depth and occurrences: ${caseName}`, () => {
        {
            const raw = { sectionPanel: { renderer: "Contentful.sectionPanel", regions } };
            assert.throws(() => mappings.parseMappings(raw));
        }
    });
}

for (const modelId of ["article.v2", "a".repeat(129)]) {
    test(`mapping parser preserves opaque model ID ${modelId}`, () => {
        const parsed = mappings.parseMappings({ [modelId]: { renderer: "Editorial.article" } });
        assert.equal(parsed[modelId].renderer, "Editorial.article");
    });
}
for (const modelId of ["__proto__", "constructor", "prototype"]) {
    test(`mapping parser rejects prototype key ${modelId}`, () => {
        assert.throws(() => mappings.parseMappings({ [modelId]: { renderer: "Editorial.article" } }), /model ID/);
    });
}
for (const [name, labelField] of [
    ["numeric", 1],
    ["nested", "copy.title"],
]) {
    test(`mapping parser ignores legacy ${name} labelField metadata`, () => {
        const parsed = mappings.parseMappings({ article: { renderer: "Editorial.article", labelField } });
        assert.equal(Object.hasOwn(parsed.article, "labelField"), false);
    });
}
