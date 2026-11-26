import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import { harness, settle, tick, Fixture } from "./helpers/transport-units.fixture.cjs";

describe("ContentfulPickerTransport.create", () => {
    const invalid = [
        { name: "absent endpoints", patch: () => ({ searchUrl: undefined, sessionUrl: undefined, csrf: undefined }) },
        { name: "server initialization error", patch: () => ({ error: "fixed failure" }) },
        { name: "missing search URL", patch: () => ({ searchUrl: "" }) },
        { name: "missing session URL", patch: () => ({ sessionUrl: "" }) },
        { name: "missing CSRF name", patch: () => ({ csrf: {} }) },
        { name: "HTTP search URL", patch: () => ({ searchUrl: "http://bm.example/Search" }) },
        { name: "foreign search origin", patch: () => ({ searchUrl: "https://other.example/Search" }) },
        { name: "foreign session origin", patch: () => ({ sessionUrl: "https://other.example/Session" }) },
        { name: "blob session URL", patch: () => ({ sessionUrl: "blob:https://bm.example/private-session" }) },
        { name: "malformed search URL", patch: () => ({ searchUrl: ":invalid" }) },
    ];
    for (const { name, patch } of invalid) {
        test(`${name} produces initialization guidance`, (t) => {
            const h = harness();
            t.after(() => h.dom.window.close());
            assert.ok(h.factory.create({ ...h.config, ...patch() }).error);
        });
        test(`${name} rejects lookup attempts`, async (t) => {
            const h = harness();
            t.after(() => h.dom.window.close());
            await assert.rejects(h.factory.create({ ...h.config, ...patch() }).request({}));
        });
        test(`${name} prevents session requests`, async (t) => {
            const h = harness();
            t.after(() => h.dom.window.close());
            await settle(h.factory.create({ ...h.config, ...patch() }).request({}));
            assert.deepEqual(h.sessions, []);
        });
    }
    test("uses inherited window.origin in a sandboxed srcdoc frame", (t) => {
        const h = harness({ inheritedOrigin: true });
        t.after(() => h.dom.window.close());
        assert.equal(h.transport.error, "");
    });
    test("retains explicitly provided initialization guidance", (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        assert.equal(
            h.factory.create({ ...h.config, error: "Fixed initialization error" }).error,
            "Fixed initialization error",
        );
    });
    test("snapshots endpoints rather than following later configuration mutations", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        h.config.searchUrl = "https://other.example/Changed";
        await h.transport.request({});
        assert.equal(h.lookups[0].url, "https://bm.example/Search");
    });
});

describe("ContentfulPickerTransport.request session stage", () => {
    const failures: { name: string; fixture: Fixture }[] = [
        { name: "failed session status", fixture: { sessionOk: false } },
        { name: "missing session content type", fixture: { sessionType: null } },
        { name: "HTML session response", fixture: { sessionType: "text/html" } },
        { name: "mismatched token name", fixture: { session: { name: "other", token: "private-token" } } },
        { name: "empty token", fixture: { session: { name: "csrf", token: "" } } },
        { name: "session network exception", fixture: { sessionFailure: new Error("private-secret") } },
    ];
    for (const { name, fixture } of failures) {
        test(`${name} rejects with fixed session guidance`, async (t) => {
            const h = harness(fixture);
            t.after(() => h.dom.window.close());
            await assert.rejects(h.transport.request({}), /Session unavailable/);
        });
        test(`${name} does not log session failures`, async (t) => {
            const h = harness(fixture);
            t.after(() => h.dom.window.close());
            await settle(h.transport.request({}));
            assert.deepEqual(h.logs, []);
        });
        test(`${name} prevents the search POST`, async (t) => {
            const h = harness(fixture);
            t.after(() => h.dom.window.close());
            await settle(h.transport.request({}));
            assert.deepEqual(h.lookups, []);
        });
    }
    test("fetches a token through the same-origin browser session", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({});
        assert.equal(h.sessions[0].options.credentials, "same-origin");
    });
    test("does not cache token bootstrap requests", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({});
        assert.equal(h.sessions[0].options.cache, "no-store");
    });
    test("rejects token-bootstrap redirects", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({});
        assert.equal(h.sessions[0].options.redirect, "error");
    });
    test("removes stale CSRF query values from the token endpoint", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({});
        assert.equal(h.sessions[0].url, "https://bm.example/Session");
    });
    test("requests a new session token for every lookup", async (t) => {
        const fixture: Fixture = {};
        const h = harness(fixture);
        t.after(() => h.dom.window.close());
        await h.transport.request({});
        fixture.session = { name: "csrf", token: "new-token" };
        await h.transport.request({});
        assert.equal(new URLSearchParams(h.lookups[1].body).get("csrf"), "new-token");
    });
});

describe("ContentfulPickerTransport.request search stage", () => {
    const failures: { name: string; fixture: Fixture }[] = [
        { name: "network failure", fixture: { mode: "network" } },
        { name: "timeout", fixture: { mode: "timeout" } },
        { name: "send exception", fixture: { mode: "throw" } },
        { name: "HTTP 199", fixture: { status: 199 } },
        { name: "HTTP 500", fixture: { status: 500 } },
        { name: "missing JSON content type", fixture: { responseType: null } },
        { name: "HTML search response", fixture: { responseType: "text/html" } },
        {
            name: "redirected search origin",
            fixture: { responseURL: "https://other.example/Search" },
        },
        {
            name: "malformed HTTP 403 body",
            fixture: { status: 403, text: "invalid-json private-token" },
        },
        {
            name: "non-CSRF HTTP 403 code",
            fixture: { status: 403, body: { code: "denied", private: "private-token" } },
        },
        { name: "malformed search JSON", fixture: { text: "invalid-json private-token" } },
    ];
    for (const { name, fixture } of failures) {
        test(`${name} rejects with fixed search guidance`, async (t) => {
            const h = harness(fixture);
            t.after(() => h.dom.window.close());
            await assert.rejects(h.transport.request({}), /Search unavailable/);
        });
        test(`${name} never logs tokens or upstream exception details`, async (t) => {
            const h = harness(fixture);
            t.after(() => h.dom.window.close());
            await settle(h.transport.request({}));
            assert.doesNotMatch(JSON.stringify(h.logs), /private/);
        });
    }
    test("preserves explicit CSRF rejection metadata", async (t) => {
        const h = harness({ status: 403, body: { code: "csrf_invalid" } });
        t.after(() => h.dom.window.close());
        await assert.rejects(h.transport.request({}), { code: "csrf_invalid", httpStatus: 403 });
    });
    test("returns app-owned items and pagination", async (t) => {
        const h = harness({ body: { items: [1], nextOffset: 2 }, responseURL: "" });
        t.after(() => h.dom.window.close());
        assert.deepEqual(JSON.parse(JSON.stringify(await h.transport.request({}))), {
            items: [1],
            nextOffset: 2,
        });
    });
    test("uses an asynchronous POST to the token-free search endpoint", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({});
        assert.deepEqual(
            { method: h.lookups[0].method, url: h.lookups[0].url, asynchronous: h.lookups[0].asynchronous },
            { method: "POST", url: "https://bm.example/Search", asynchronous: true },
        );
    });
    test("encodes lookup parameters together with the fresh token", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({ entryId: "a & b", csrf: "stale" });
        assert.deepEqual(Object.fromEntries(new URLSearchParams(h.lookups[0].body)), {
            entryId: "a & b",
            csrf: "private-token",
        });
    });
    test("sets the search timeout", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({});
        assert.equal(h.lookups[0].timeout, 20000);
    });
    test("uses URL-encoded search content", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({});
        assert.equal(h.lookups[0].headers["Content-Type"], "application/x-www-form-urlencoded;charset=UTF-8");
    });
    test("disables caching for the search POST", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({});
        assert.equal(h.lookups[0].headers["Cache-Control"], "no-store");
    });
});

describe("ContentfulPickerTransport.request cancellation", () => {
    test("preserves a session-stage AbortError", async (t) => {
        const h = harness({ sessionFailure: Object.assign(new Error("cancelled"), { name: "AbortError" }) });
        t.after(() => h.dom.window.close());
        await assert.rejects(h.transport.request({}), { name: "AbortError" });
    });
    test("does not log session cancellation as a failure", async (t) => {
        const h = harness({ sessionFailure: Object.assign(new Error("cancelled"), { name: "AbortError" }) });
        t.after(() => h.dom.window.close());
        await settle(h.transport.request({}));
        assert.deepEqual(h.logs, []);
    });
    test("rejects cancellation between token parsing and search send", async (t) => {
        const controller = new AbortController();
        const h = harness({ onJson: () => controller.abort() });
        t.after(() => h.dom.window.close());
        await assert.rejects(h.transport.request({}, controller.signal), { name: "AbortError" });
    });
    test("does not send a search after cancellation during token parsing", async (t) => {
        const controller = new AbortController();
        const h = harness({ onJson: () => controller.abort() });
        t.after(() => h.dom.window.close());
        await settle(h.transport.request({}, controller.signal));
        assert.deepEqual(h.lookups, []);
    });
    test("forwards the caller signal to token bootstrap", async (t) => {
        const controller = new AbortController();
        const h = harness();
        t.after(() => h.dom.window.close());
        await h.transport.request({}, controller.signal);
        assert.equal(h.sessions[0].options.signal, controller.signal);
    });
    test("aborts an in-flight search XHR", async (t) => {
        const h = harness({ mode: "pending" });
        t.after(() => h.dom.window.close());
        const controller = new AbortController();
        const pending = h.transport.request({}, controller.signal);
        await tick();
        controller.abort();
        await settle(pending);
        assert.equal(h.aborts(), 1);
    });
    test("rejects an aborted in-flight search with AbortError", async (t) => {
        const h = harness({ mode: "pending" });
        t.after(() => h.dom.window.close());
        const controller = new AbortController();
        const pending = h.transport.request({}, controller.signal);
        await tick();
        controller.abort();
        await assert.rejects(pending, { name: "AbortError" });
    });
    test("removes cancellation wiring after a completed search", async (t) => {
        const h = harness();
        t.after(() => h.dom.window.close());
        const controller = new AbortController();
        await h.transport.request({}, controller.signal);
        controller.abort();
        assert.equal(h.aborts(), 0);
    });
});
