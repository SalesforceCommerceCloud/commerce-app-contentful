import { test } from "node:test";
import assert = require("node:assert/strict");
import { pickerAPI, plain } from "./helpers/picker-api.fixture.cjs";

const failures = {
    search: {
        message: "Contentful items could not be loaded. Check the connection settings, then try again.",
        event: "picker.search_failed",
    },
    assets: {
        message: "Contentful images could not be loaded. Check the connection settings, then try again.",
        event: "picker.assets_failed",
    },
    videos: {
        message: "Contentful videos could not be loaded. Check the connection settings, then try again.",
        event: "picker.videos_failed",
    },
};
for (const [endpoint, id] of [
    ["search", "entryId"],
    ["assets", "assetId"],
    ["videos", "assetId"],
] as const) {
    test(`${endpoint}: returns the collaborator's safe summary result`, () => {
        const h = pickerAPI();
        assert.deepEqual(h.run(endpoint), h.result);
    });
    test(`${endpoint}: returns HTTP 200 after a successful lookup`, () => {
        const h = pickerAPI();
        h.run(endpoint);
        assert.equal(h.output.status, 200);
    });
    test(`${endpoint}: defaults absent query, saved ID and offset at intake`, () => {
        const h = pickerAPI();
        h.run(endpoint);
        assert.deepEqual(plain(h.calls.lookups), [{ endpoint, options: { site: {}, query: "", [id]: "", offset: 0 } }]);
    });
    test(`${endpoint}: ignores browser site authority and forwards opaque saved IDs`, () => {
        const h = pickerAPI({
            values: { [id]: "opaque / ? & : ü", site: "attacker" },
        });
        h.run(endpoint);
        assert.deepEqual(plain(h.calls.lookups), [
            {
                endpoint,
                options: { site: {}, query: "", [id]: "opaque / ? & : ü", offset: 0 },
            },
        ]);
    });
    test(`${endpoint}: passes the selected site object to the service`, () => {
        const h = pickerAPI({ values: { site: "attacker" } });
        h.run(endpoint);
        assert.equal((h.calls.lookups[0].options as { site: unknown }).site, h.selected);
    });
    test(`${endpoint}: forwards query text and the inclusive maximum offset`, () => {
        const h = pickerAPI({
            values: { q: "summer & preview=true", offset: "10000" },
        });
        h.run(endpoint);
        assert.deepEqual(plain(h.calls.lookups), [
            {
                endpoint,
                options: {
                    site: {},
                    query: "summer & preview=true",
                    [id]: "",
                    offset: 10000,
                },
            },
        ]);
    });
    for (const [condition, options, status] of [
        ["GET", { method: "GET" }, 405],
        ["invalid CSRF", { csrf: false }, 403],
        ["no selected merchant", { selected: false }, 400],
        ["negative offset", { values: { offset: "-1" } }, 400],
        ["excessive offset", { values: { offset: "10001" } }, 400],
        ["fractional offset", { values: { offset: "1.1" } }, 400],
        ["nonnumeric offset", { values: { offset: "invalid" } }, 400],
        ["infinite offset", { values: { offset: "Infinity" } }, 400],
        ["ambiguous saved ID and query", { values: { [id]: "saved", q: "search" } }, 400],
    ] as const) {
        test(`${endpoint}: rejects ${condition} with HTTP ${status}`, () => {
            const h = pickerAPI(options);
            h.run(endpoint);
            assert.equal(h.output.status, status);
        });
        test(`${endpoint}: never calls a service for ${condition}`, () => {
            const h = pickerAPI(options);
            h.run(endpoint);
            assert.deepEqual(h.calls.lookups, []);
        });
    }
    test(`${endpoint}: advertises POST when rejecting another method`, () => {
        const h = pickerAPI({ method: "GET" });
        h.run(endpoint);
        assert.deepEqual(h.output.headers, { Allow: "POST" });
    });
    test(`${endpoint}: checks method before validating CSRF`, () => {
        const h = pickerAPI({ method: "GET" });
        h.run(endpoint);
        assert.equal(h.calls.csrf, 0);
    });
    test(`${endpoint}: rejects invalid CSRF before resolving credentials`, () => {
        const h = pickerAPI({ csrf: false });
        h.run(endpoint);
        assert.equal(h.calls.selected, 0);
    });
    test(`${endpoint}: identifies explicit CSRF rejection safely`, () => {
        const h = pickerAPI({ csrf: false });
        assert.equal(h.run(endpoint).code, "csrf_invalid");
    });
    test(`${endpoint}: logs only safe CSRF rejection metadata`, () => {
        const h = pickerAPI({ csrf: false });
        h.run(endpoint);
        assert.deepEqual(plain(h.calls.logs), [["warn", "picker.csrf_invalid", {}]]);
    });
    test(`${endpoint}: returns a fixed localized error after service failure`, () => {
        const h = pickerAPI({
            failure: new Error("private content Bearer secret"),
        });
        assert.deepEqual(h.run(endpoint), {
            error: failures[endpoint].message,
        });
    });
    test(`${endpoint}: returns HTTP 502 after service failure`, () => {
        const h = pickerAPI({
            failure: new Error("private content Bearer secret"),
        });
        h.run(endpoint);
        assert.equal(h.output.status, 502);
    });
    test(`${endpoint}: logs safe service failure metadata`, () => {
        const h = pickerAPI({
            failure: new Error("private content Bearer secret"),
        });
        h.run(endpoint);
        assert.deepEqual(plain(h.calls.logs), [["error", failures[endpoint].event, { errorType: "Error" }]]);
    });
    test(`${endpoint}: classifies the original service exception at the diagnostic boundary`, () => {
        const failure = new Error("private content");
        const h = pickerAPI({ failure });
        h.run(endpoint);
        assert.equal(h.calls.errorTypes[0], failure);
    });
    for (const [condition, options] of [
        ["success", {}],
        ["method rejection", { method: "GET" }],
        ["CSRF rejection", { csrf: false }],
        ["site rejection", { selected: false }],
        ["invalid input", { values: { offset: "-1" } }],
        ["service failure", { failure: new Error("secret") }],
    ] as const) {
        test(`${endpoint}: uses public no-cache expiry for ${condition}`, () => {
            const h = pickerAPI(options);
            h.run(endpoint);
            assert.equal(h.output.expires, 0);
        });
        test(`${endpoint}: sends JSON for ${condition}`, () => {
            const h = pickerAPI(options);
            h.run(endpoint);
            assert.equal(h.output.type, "application/json");
        });
    }
}
for (const [condition, options] of [
    ["non-GET method", { method: "POST" }],
    ["missing AJAX header", { method: "GET", header: "" }],
    ["incorrect AJAX header", { method: "GET", header: "xmlhttprequest" }],
] as const) {
    test(`sessionToken: rejects ${condition}`, () => {
        const h = pickerAPI(options);
        h.run("sessionToken");
        assert.equal(h.output.status, 403);
    });
    test(`sessionToken: generates no token for ${condition}`, () => {
        const h = pickerAPI(options);
        h.run("sessionToken");
        assert.equal(h.calls.generated, 0);
    });
}
test("sessionToken: returns only a fresh browser-session name and token", () => {
    const h = pickerAPI({ method: "GET" });
    assert.deepEqual(h.run("sessionToken"), {
        name: "csrf",
        token: "browser-token",
    });
});
test("sessionToken: accepts AJAX GET without validating the token it bootstraps", () => {
    const h = pickerAPI({ method: "GET", csrf: false });
    h.run("sessionToken");
    assert.equal(h.output.status, 200);
});
test("sessionToken: does not call Contentful", () => {
    const h = pickerAPI({ method: "GET" });
    h.run("sessionToken");
    assert.deepEqual(h.calls.lookups, []);
});
test("sessionToken: does not log the generated token", () => {
    const h = pickerAPI({ method: "GET" });
    h.run("sessionToken");
    assert.deepEqual(h.calls.logs, []);
});
test("sessionToken: disables response caching through native expiry", () => {
    const h = pickerAPI({ method: "GET" });
    h.run("sessionToken");
    assert.equal(h.output.expires, 0);
});
test("sessionToken: returns JSON without granting CORS access", () => {
    const h = pickerAPI({ method: "GET" });
    h.run("sessionToken");
    assert.deepEqual({ type: h.output.type, headers: h.output.headers }, { type: "application/json", headers: {} });
});
