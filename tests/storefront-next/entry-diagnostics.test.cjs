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
    load,
    entry,
    payload,
    config,
    mappings,
    configuredMappings,
    propsAdapter,
    client,
} = require("./helpers/entry.fixture.cjs");

test("selected-entry diagnostics report HTTP failures without secrets", async () => {
    const responses = [
        { ok: true, status: 200, json: async () => payload("entry1") },
        {
            ok: false,
            status: 403,
            json: async () => {
                throw new Error("secret content");
            },
        },
        {
            ok: false,
            status: 403,
            json: async () => {
                throw new Error("secret content");
            },
        },
    ];
    const events = [];
    const diagnostic = (event, metadata, level) => events.push({ event, metadata, level });
    const api = client(async () => responses.shift());
    await api.fetchContentfulEntry(config, "secret", "entry1", diagnostic, configuredMappings);
    assert.equal(await api.fetchContentfulEntry(config, "secret", "entry1", diagnostic, configuredMappings), null);
    const failedAttempt = events.find((item) => item.event === "contentful.fetch.attempt_failed");
    assert.equal(failedAttempt.metadata.httpStatus, 403);
    assert.equal(failedAttempt.metadata.stage, "fetch");
    assert.equal(failedAttempt.metadata.attempt, 1);
    assert.equal(failedAttempt.metadata.willRetry, false);
    events.length = 0;
    assert.equal(await api.fetchContentfulEntry(config, "secret", "entry2", diagnostic, configuredMappings), null);
    assert.equal(JSON.stringify(events).includes("secret"), false);
});

test("mapping diagnostics identify omitted fields and unmapped models without logging values", () => {
    const events = [];
    const diagnostic = (event, metadata, level) => events.push({ event, metadata, level });
    const resolved = mappings.parseMappings(
        JSON.stringify({
            featurePanel: {
                renderer: "Content.hero",
                fields: { title: "missing" },
                defaults: { title: "secret-default" },
            },
        }),
    );
    const result = propsAdapter.adaptContentfulProps(entry("entry1"), new Map(), resolved, new Map(), diagnostic);
    assert.equal(result.props.title, "secret-default");
    assert.equal(events[0].event, "contentful.mapping.field_missing");
    assert.equal(events[0].metadata.hasDefault, true);
    assert.equal(events[0].level, "debug");
    assert.equal(
        propsAdapter.adaptContentfulProps(entry("entry1", "unknown"), new Map(), resolved, new Map(), diagnostic),
        null,
    );
    assert.equal(events[1].event, "contentful.mapping.model_missing");
    assert.equal(JSON.stringify(events).includes("secret-default"), false);
});

for (const { stage, preferences, configuration } of [
    {
        stage: "preferences",
        preferences: async () => {
            throw new Error("private preference failure");
        },
        configuration: () => config,
    },
    {
        stage: "configuration",
        preferences: async () => ({}),
        configuration: () => {
            throw new Error("secret credentials");
        },
    },
]) {
    test(`loader diagnostics classify ${stage} exceptions without credentials`, async () => {
        const events = [];
        const logger = Object.fromEntries(
            ["error", "warn", "info", "debug"].map((level) => [
                level,
                (event, metadata) => events.push({ event, metadata, level }),
            ]),
        );
        const loader = load(
            "storefront-next/src/components/contentful-content/loaders.server.ts",
            {},
            {
                "@/lib/logger.server": { getLogger: () => logger },
                "@/extensions/contentful/lib/renderer-registry": { contentfulRendererRegistry: {} },
                "@/extensions/contentful/lib/mappings": mappings,
                "@salesforce/storefront-next-runtime/data-store": { getSitePreferencesLazy: preferences },
                "@/extensions/contentful/lib/get-config.server": {
                    getContentfulConfig: configuration,
                    getContentfulToken: () => "secret",
                },
                "@/extensions/contentful/lib/entry.server": {},
            },
        );
        assert.equal(
            await loader.loadContentfulContent({
                componentData: { data: { contentfulEntry: { entryId: "entry1" } } },
                context: {},
            }),
            null,
        );
        assert.equal(events.at(-1).metadata.stage, stage);
        assert.equal(JSON.stringify(events).includes("secret"), false);
    });
}

for (const { stage, json } of [
    {
        stage: "response_parse",
        json: async () => {
            throw new SyntaxError("secret-content");
        },
    },
    { stage: "mapping", json: async (item) => ({ items: [item] }) },
]) {
    test(`selected-entry diagnostics classify ${stage} failures without exposing exception text or props`, async () => {
        const events = [];
        const item = entry("entry1");
        const cyclic = { private: "secret-content" };
        cyclic.self = cyclic;
        item.fields.heading = cyclic;
        const api = client(async () => ({ ok: true, status: 200, json: () => json(item) }));
        assert.equal(
            await api.fetchContentfulEntry(
                config,
                "secret-token",
                "entry1",
                (event, metadata, level) => events.push({ event, metadata, level }),
                configuredMappings,
            ),
            null,
        );
        const failed = events.find((item) => item.event === "contentful.fetch.attempt_failed");
        assert.equal(failed.metadata.stage, stage);
        assert.equal(failed.metadata.httpStatus, 200);
        assert.equal(JSON.stringify(events).includes("secret"), false);
    });
}

test("selected-entry mapping diagnostics identify the invalid prop", async () => {
    const events = [];
    const item = entry("entry1");
    const cyclic = { private: "secret-content" };
    cyclic.self = cyclic;
    item.fields.heading = cyclic;
    const api = client(async () => ({ ok: true, status: 200, json: async () => ({ items: [item] }) }));
    await api.fetchContentfulEntry(
        config,
        "secret-token",
        "entry1",
        (event, metadata, level) => events.push({ event, metadata, level }),
        configuredMappings,
    );
    assert.ok(
        events.some((item) => item.event === "contentful.mapping.value_invalid" && item.metadata.prop === "heading"),
    );
});
