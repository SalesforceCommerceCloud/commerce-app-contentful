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
const { quietLogger, load, json, config, mappings, configuredMappings } = require("./helpers/entry.fixture.cjs");

test("React wrapper selects arbitrary registered renderers and waits for browser registration", () => {
    const h = (type, props) => ({ type, props });
    const Arbitrary = () => {};
    let concrete = true,
        known = true;
    let registrationError = undefined;
    const pending = Promise.resolve();
    const registry = {
        has: () => known,
        hasConcreteComponent: () => concrete,
        getRegistrationError: () => registrationError,
        loadAndRegister: () => pending,
        getComponent: () => Arbitrary,
    };
    const component = load(
        "storefront-next/src/components/contentful-content/index.tsx",
        {},
        {
            "react/jsx-runtime": { jsx: h },
            "@/lib/decorators/component": { Component: () => (target) => target },
            "@/lib/decorators/attribute-definition": { AttributeDefinition: () => () => {} },
            "@/lib/decorators/region-definition": { RegionDefinition: () => (target) => target },
            "@/extensions/contentful/lib/renderer-registry": {
                contentfulRendererRegistry: registry,
            },
            "./loaders.server": { loadContentfulContent: () => {} },
        },
    );
    const data = { renderer: "Editorial.newRenderer", props: { title: "Config title", enabled: false } };
    const outer = { id: "authored-component" };
    const result = component.default({ data, component: outer, regionId: "main" });
    assert.equal(result.type, Arbitrary);
    assert.equal(result.props.title, "Config title");
    assert.equal(result.props.enabled, false);
    assert.equal(result.props.component, outer);
    assert.equal(result.props.regionId, "main");
    assert.equal(result.props.designMetadata, undefined);
    concrete = false;
    try {
        component.default({ data });
        assert.fail("Must suspend");
    } catch (error) {
        assert.equal(error, pending);
    }
    registrationError = new Error("chunk failed");
    assert.throws(() => component.default({ data }), /chunk failed/);
    known = false;
    assert.equal(component.default({ data }), null);
    assert.equal(component.default({ data: null }), null);
    assert.equal(component.default({ data: { renderer: "Content.contentfulContent", props: {} } }), null);
    assert.equal(typeof component.loader, "function");
});

function contentLoaderFixture() {
    const state = {
        preferences: { contentfulContentMappings: JSON.stringify({ promo: { renderer: "Contentful.featurePanel" } }) },
    };
    const fetches = [];
    const errors = [];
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
            "@salesforce/storefront-next-runtime/data-store": { getSitePreferencesLazy: async () => state.preferences },
            "@/extensions/contentful/lib/mappings": mappings,
            "@/lib/logger.server": {
                getLogger: () => ({ warn() {}, info() {}, debug() {}, error: (...args) => errors.push(args) }),
            },
            "@/extensions/contentful/lib/get-config.server": {
                getContentfulConfig: () => config,
                getContentfulToken: () => "secret",
            },
            "@/extensions/contentful/lib/entry.server": {
                fetchContentfulEntry: async (c, token, selection, diagnostic, resolved, referenceDepth) => {
                    fetches.push({ selection, resolved: json(resolved), referenceDepth });
                    return { renderer: "Contentful.featurePanel", props: {} };
                },
            },
        },
    );
    return { state, fetches, errors, loader: loader.loadContentfulContent };
}

test("component loader unwraps the Page Designer selection and uses current storefront mappings across BM changes", async () => {
    const h = contentLoaderFixture();
    const args = { context: {}, componentData: { data: { contentfulEntry: { entryId: "a" } } } };
    assert.equal((await h.loader(args)).renderer, "Contentful.featurePanel");
    h.state.preferences.contentfulContentMappings = "invalid";
    assert.equal((await h.loader(args)).renderer, "Contentful.featurePanel");
    const raw = JSON.stringify({
        promo: { renderer: "Contentful.featurePanel" },
        other: { renderer: "Contentful.featurePanel" },
    });
    h.state.preferences = {
        contentfulContentMappings: raw,
        contentfulMappingMaxModels: 2,
        contentfulMappingMaxCharacters: raw.length,
        contentfulReferenceDepth: 5,
    };
    assert.equal((await h.loader(args)).renderer, "Contentful.featurePanel");
    assert.deepEqual(h.fetches, [
        { selection: "a", resolved: json(configuredMappings), referenceDepth: undefined },
        { selection: "a", resolved: json(configuredMappings), referenceDepth: undefined },
        { selection: "a", resolved: json(configuredMappings), referenceDepth: 5 },
    ]);
    assert.deepEqual(h.errors, []);
});

for (const [name, value] of [
    ["raw string", "a"],
    ["cleared", null],
    ["missing entry ID", {}],
    ["numeric entry ID", { entryId: 123 }],
    ["array", ["a"]],
]) {
    test(`component loader rejects ${name} editor selections before fetching`, async () => {
        const h = contentLoaderFixture();
        assert.equal(await h.loader({ context: {}, componentData: { data: { contentfulEntry: value } } }), null);
        assert.deepEqual(h.fetches, []);
        assert.deepEqual(h.errors, []);
    });
}
for (const [name, limits] of [
    ["model count", { contentfulMappingMaxModels: 1 }],
    ["serialized size", { contentfulMappingMaxCharacters: 1 }],
]) {
    test(`component loader ignores obsolete BM ${name} limits`, async () => {
        const h = contentLoaderFixture();
        h.state.preferences = {
            ...h.state.preferences,
            contentfulContentMappings: JSON.stringify({
                promo: { renderer: "Contentful.featurePanel" },
                other: { renderer: "Contentful.featurePanel" },
            }),
            ...limits,
        };
        assert.equal(
            (await h.loader({ context: {}, componentData: { data: { contentfulEntry: { entryId: "a" } } } })).renderer,
            "Contentful.featurePanel",
        );
        assert.deepEqual(h.fetches, [
            { selection: "a", resolved: json(configuredMappings), referenceDepth: undefined },
        ]);
        assert.deepEqual(h.errors, []);
    });
}

test("loader rejects missing renderers and target loaders and registers valid renderers before returning data", async () => {
    let known = false,
        hasLoader = false,
        registrations = 0,
        errors = 0;
    const registry = {
        has: () => known,
        hasLoaders: () => hasLoader,
        loadAndRegister: async () => {
            registrations++;
        },
    };
    const loader = load(
        "storefront-next/src/components/contentful-content/loaders.server.ts",
        {},
        {
            "@/extensions/contentful/lib/renderer-registry": {
                contentfulRendererRegistry: registry,
            },
            "@salesforce/storefront-next-runtime/data-store": {
                getSitePreferencesLazy: async () => ({
                    contentfulContentMappings: JSON.stringify({
                        x: { renderer: "Editorial.brandNew", fields: { title: "name" } },
                    }),
                }),
            },
            "@/extensions/contentful/lib/mappings": mappings,
            "@/lib/logger.server": { getLogger: () => ({ warn() {}, info() {}, debug() {}, error: () => errors++ }) },
            "@/extensions/contentful/lib/get-config.server": {
                getContentfulConfig: () => config,
                getContentfulToken: () => "secret",
            },
            "@/extensions/contentful/lib/entry.server": {
                fetchContentfulEntry: async () => ({ renderer: "Editorial.brandNew", props: { title: "Mapped" } }),
            },
        },
    );
    const args = { context: {}, componentData: { data: { contentfulEntry: { entryId: "one" } } } };
    assert.equal(await loader.loadContentfulContent(args), null);
    known = true;
    hasLoader = true;
    assert.equal(await loader.loadContentfulContent(args), null);
    assert.equal(registrations, 0);
    hasLoader = false;
    const data = await loader.loadContentfulContent(args);
    assert.equal(data.renderer, "Editorial.brandNew");
    assert.equal(registrations, 1);
    assert.equal(errors, 2);
});

test("loader validates and imports native Region descendants separately from the raw root", async () => {
    let childLoader = true;
    const imported = [];
    const data = {
        renderer: "Contentful.sectionPanel",
        props: {},
        regions: [
            {
                id: "cta",
                components: [
                    { renderer: "Contentful.sectionPanel", props: {} },
                    { renderer: "Contentful.textPanel", props: {} },
                ],
            },
        ],
    };
    const loader = load(
        "storefront-next/src/components/contentful-content/loaders.server.ts",
        {},
        {
            "@/lib/page-designer/registry": {
                registry: {
                    has: () => true,
                    hasLoaders: () => childLoader,
                    loadAndRegister: async (id) => imported.push(`region:${id}`),
                },
            },
            "@/extensions/contentful/lib/renderer-registry": {
                contentfulRendererRegistry: {
                    has: () => true,
                    hasLoaders: () => false,
                    loadAndRegister: async (id) => imported.push(`root:${id}`),
                },
            },
            "@salesforce/storefront-next-runtime/data-store": { getSitePreferencesLazy: async () => ({}) },
            "@/extensions/contentful/lib/mappings": mappings,
            "@/lib/logger.server": { getLogger: () => quietLogger },
            "@/extensions/contentful/lib/get-config.server": {
                getContentfulConfig: () => config,
                getContentfulToken: () => "secret",
            },
            "@/extensions/contentful/lib/entry.server": { fetchContentfulEntry: async () => data },
        },
    );
    const args = { context: {}, componentData: { data: { contentfulEntry: { entryId: "banner" } } } };
    assert.equal(await loader.loadContentfulContent(args), null);
    assert.equal(imported.length, 0);
    childLoader = false;
    assert.equal(await loader.loadContentfulContent(args), data);
    assert.deepEqual(imported.sort(), [
        "region:Contentful.sectionPanel",
        "region:Contentful.textPanel",
        "root:Contentful.sectionPanel",
    ]);
});
