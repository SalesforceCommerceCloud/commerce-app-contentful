/** Copyright 2026 Salesforce, Inc. Licensed under the Apache License, Version 2.0. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const base = path.resolve(__dirname, "../../package/storefront-next/src/extensions/contentful/lib");

/** Run the real transport with controlled responses, delays, timeout signals and private settings. */
function harness(fetch, settings = {}) {
    const events = [];
    const delays = [];
    const timeouts = [];
    function load(file) {
        const source = fs.readFileSync(path.join(base, file), "utf8");
        const js = ts.transpileModule(source, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        }).outputText;
        const exports = {};
        vm.runInNewContext(js, {
            exports,
            module: { exports },

            fetch,
            Date,
            AbortSignal: {
                timeout: (ms) => {
                    timeouts.push(ms);
                    return "timeout-signal";
                },
            },
            setTimeout: (resolve, ms) => {
                delays.push(ms);
                resolve();
            },
            require(id) {
                if (id === "./diagnostics") {
                    return load("diagnostics.ts");
                }
                throw new Error(`Unexpected import: ${id}`);
            },
        });
        return exports;
    }
    const { requestContentful } = load("request.server.ts");
    return {
        events,
        delays,
        timeouts,
        request: (resource, adapt = (payload) => payload) =>
            requestContentful({
                url: new URL("https://cdn.contentful.com/entries?sys.id=entry1"),
                token: "private-token",
                resource,
                metadata: { entryId: "entry1" },
                diagnostic: (event, metadata, level) => events.push({ event, metadata, level }),
                adapt,
                ...settings,
            }),
    };
}

for (const resource of ["entry", "asset"]) {
    for (const status of [400, 401, 403, 404, 410]) {
        test(`${resource} transport stops on HTTP ${status} without parsing or adapting`, async () => {
            const calls = [];
            const parsed = [];
            const adapted = [];
            const h = harness(async (...args) => {
                calls.push(args);
                return {
                    ok: false,
                    status,
                    json: () => {
                        parsed.push(true);
                        return {};
                    },
                };
            });
            assert.equal(
                await h.request(resource, (payload) => {
                    adapted.push(payload);
                    return payload;
                }),
                null,
            );
            assert.equal(calls.length, 1);
            assert.deepEqual(parsed, []);
            assert.deepEqual(adapted, []);
            assert.deepEqual(h.delays, []);
            assert.ok(h.events.some(({ metadata }) => metadata.httpStatus === status));
        });
    }
    for (const { name, fetch, stage } of [
        { name: "HTTP 429", fetch: async () => ({ ok: false, status: 429 }), stage: "fetch" },
        { name: "HTTP 500", fetch: async () => ({ ok: false, status: 500 }), stage: "fetch" },
        { name: "HTTP 503", fetch: async () => ({ ok: false, status: 503 }), stage: "fetch" },
        {
            name: "network failure",
            fetch: async () => {
                throw new TypeError("private-token: private content");
            },
            stage: "fetch",
        },
        {
            name: "invalid JSON",
            fetch: async () => ({
                ok: true,
                status: 200,
                json: () => {
                    throw new SyntaxError("private content");
                },
            }),
            stage: "response_parse",
        },
    ]) {
        test(`${resource} transport bounds retries after ${name} and reports safe attempts`, async () => {
            let calls = 0;
            const h = harness(async (...args) => {
                calls++;
                return fetch(...args);
            });
            assert.equal(await h.request(resource), null);
            assert.equal(calls, 3);
            assert.deepEqual(h.delays, [150, 300]);
            const failures = h.events.filter(({ metadata }) => metadata.willRetry !== undefined);
            assert.deepEqual(
                failures.map(({ metadata }) => metadata.willRetry),
                [true, true, false],
            );
            assert.equal(h.events.at(-1).metadata.attempts, 3);
            assert.equal(failures[0].metadata.stage, stage);
            assert.doesNotMatch(JSON.stringify(h.events), /private-token|private content/);
        });
    }
    test(`${resource} transport returns a recovered response and applies timeout and credentials`, async () => {
        const calls = [];
        const responses = [
            { ok: false, status: 429 },
            { ok: true, status: 200, json: async () => ({ value: 7 }) },
        ];
        const h = harness(
            async (url, options) => {
                calls.push({
                    host: url.hostname,
                    authorization: options.headers.Authorization,
                    signal: options.signal,
                });
                return responses.shift();
            },
            { fetchTimeoutMs: 2000 },
        );
        const result = await h.request(resource, (payload) => ({ mapped: payload.value }));
        assert.equal(result.data.mapped, 7);
        assert.equal(result.attempt, 2);
        assert.deepEqual(
            calls,
            Array(2).fill({
                host: "cdn.contentful.com",
                authorization: "Bearer private-token",
                signal: "timeout-signal",
            }),
        );
        assert.deepEqual(h.timeouts, [2000, 2000]);
        assert.deepEqual(h.delays, [150]);
        assert.doesNotMatch(JSON.stringify(h.events), /private-token/);
    });
    for (const { name, adapt, retries } of [
        {
            name: "an adaptation exception",
            retries: [false],
            adapt: () => {
                throw new TypeError("private content");
            },
        },
        { name: "an unavailable adaptation", retries: [], adapt: () => null },
    ]) {
        test(`${resource} transport never retries ${name}`, async () => {
            let calls = 0;
            const h = harness(async () => {
                calls++;
                return { ok: true, status: 200, json: async () => ({ value: 7 }) };
            });
            assert.equal(await h.request(resource, adapt), null);
            assert.equal(calls, 1);
            assert.deepEqual(h.delays, []);
            assert.deepEqual(
                h.events
                    .filter(({ metadata }) => metadata.stage === "mapping")
                    .map(({ metadata }) => metadata.willRetry),
                retries,
            );
            assert.doesNotMatch(JSON.stringify(h.events), /private content/);
        });
    }
}
for (const { name, settings, attempts, timeout } of [
    { name: "non-finite", settings: { fetchRetries: NaN, fetchTimeoutMs: Infinity }, attempts: 3, timeout: 4000 },
    { name: "below minimum", settings: { fetchRetries: -1, fetchTimeoutMs: 0 }, attempts: 3, timeout: 4000 },
    { name: "above maximum", settings: { fetchRetries: 4, fetchTimeoutMs: 30001 }, attempts: 3, timeout: 4000 },
    { name: "fractional", settings: { fetchRetries: 1.5, fetchTimeoutMs: 1.5 }, attempts: 3, timeout: 4000 },
    { name: "zero retries", settings: { fetchRetries: 0, fetchTimeoutMs: 1 }, attempts: 1, timeout: 1 },
]) {
    test(`transport settings use bounded defaults: ${name}`, async () => {
        let calls = 0;
        const h = harness(async () => {
            calls++;
            throw new Error("network");
        }, settings);
        assert.equal(await h.request("entry"), null);
        assert.equal(calls, attempts);
        assert.deepEqual(h.timeouts, Array(attempts).fill(timeout));
    });
}

test("transport settings are resolved for each call rather than captured at module initialization", async () => {
    let calls = 0;
    const settings = { fetchRetries: 0, fetchTimeoutMs: 1000 };
    const h = harness(async () => {
        calls++;
        throw new Error("network");
    }, settings);
    assert.equal(await h.request("entry"), null);
    assert.equal(calls, 1);
    settings.fetchRetries = 1;
    settings.fetchTimeoutMs = 2000;
    assert.equal(await h.request("asset"), null);
    assert.equal(calls, 3);
    assert.deepEqual(h.timeouts, [1000, 2000, 2000]);
});
