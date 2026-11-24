import { test, type TestContext } from "node:test";
import assert = require("node:assert/strict");
import {
    entry,
    result,
    summary,
    page,
    server,
    csrf,
    browser,
    response,
    settle,
} from "./helpers/entry-picker.fixture.cjs";

/** Each integration case builds its own browser and real BM adapter/session boundary. */
async function mounted(t: TestContext) {
    const app = server((url: URL) =>
        url.searchParams.has("sys.id") ? result() : result([entry("chosen", "featurePanel", "<b>Sale</b>")]),
    );
    const ui = browser(
        ({ parameters, options }) => {
            const output = app.request(parameters, options.method);
            return response(output.data, output.status);
        },
        {
            sessionFetcher: () => {
                const output = app.request({}, "GET", "Session");
                return response(output.data, output.status);
            },
        },
    );
    t.after(ui.close);
    await ui.ready();
    return ui;
}
type IntegratedEditor = Awaited<ReturnType<typeof mounted>>;
async function searched(ui: IntegratedEditor) {
    await ui.open();
    await ui.type("su");
    await ui.type("summer sale");
    ui.flushTimers();
    await settle();
}
async function selected(t: TestContext) {
    const ui = await mounted(t);
    await searched(ui);
    await ui.key("ArrowDown");
    await ui.key("Enter");
    return ui;
}
async function cleared(t: TestContext) {
    const ui = await selected(t);
    await ui.open();
    (ui.options()[0] as HTMLElement).click();
    await ui.update();
    return ui;
}

test("integration: editor initialization does not fetch entries", async (t) => {
    const ui = await mounted(t);
    assert.equal(ui.requests.length, 0);
});
test("integration: text discovery waits for its debounce", async (t) => {
    const ui = await mounted(t);
    await ui.open();
    await ui.type("su");
    await ui.type("summer sale");
    assert.deepEqual(ui.requests.map(({ parameters }) => parameters.q).filter(Boolean), []);
});
test("integration: text discovery submits only the latest query", async (t) => {
    const ui = await mounted(t);
    await searched(ui);
    assert.deepEqual(ui.requests.map(({ parameters }) => parameters.q).filter(Boolean), ["summer sale"]);
});
test("integration: discovery uses native XHR with browser-session CSRF", async (t) => {
    const ui = await mounted(t);
    await searched(ui);
    const request = ui.requests.find(({ parameters }) => parameters.q === "summer sale")!;
    assert.deepEqual(
        { method: request.options.method, transport: request.options.transport, csrf: request.parameters.csrf_token },
        { method: "POST", transport: "iframe-xhr", csrf: "bm-session-csrf" },
    );
});
test("integration: real provider titles render literally in the editor", async (t) => {
    const ui = await mounted(t);
    await searched(ui);
    assert.equal(ui.options()[0].textContent, "<b>Sale</b>");
});
test("integration: real provider titles cannot create editor markup", async (t) => {
    const ui = await mounted(t);
    await searched(ui);
    assert.equal(ui.window.document.querySelector("b"), null);
});
test("integration: discovery does not commit an editor value", async (t) => {
    const ui = await mounted(t);
    await searched(ui);
    assert.equal(ui.changes().length, 0);
});
test("integration: keyboard selection persists the entryId object", async (t) => {
    const ui = await selected(t);
    assert.deepEqual(ui.changes().at(-1)!.payload, { entryId: "chosen" });
});
test("integration: committed entry selection displays its authored title", async (t) => {
    const ui = await selected(t);
    assert.equal(ui.input.value, "<b>Sale</b>");
});
test("integration: explicit clearing persists null", async (t) => {
    const ui = await cleared(t);
    assert.equal(ui.changes().at(-1)!.payload, null);
});
test("integration: clearing a required selection invalidates the editor", async (t) => {
    const ui = await cleared(t);
    assert.equal(ui.input.getAttribute("aria-invalid"), "true");
});
test("integration: a cleared optional selection remains valid", async (t) => {
    const ui = await cleared(t);
    ui.subscriptions["sfcc:required"](false);
    await ui.update();
    assert.equal(ui.input.getAttribute("aria-invalid"), "false");
});

for (const [action, parameters, method] of [
    ["Search", csrf, "POST"],
    ["Assets", csrf, "POST"],
    ["Videos", csrf, "POST"],
    ["Session", {}, "GET"],
] as const) {
    test(`integration: ${action} standalone adapter returns PIPELET_NEXT`, () => {
        const app = server();
        app.request(parameters, method, action);
        assert.equal(app.completions[0].result, "next");
    });
    test(`integration: ${action} direct JSON pipeline finishes with stop-node`, () => {
        const app = server();
        app.request(parameters, method, action);
        assert.equal(app.completions[0].stops, true);
    });
    test(`integration: ${action} uses native expiry instead of a restricted cache header`, () => {
        const app = server();
        const output = app.request(parameters, method, action);
        assert.deepEqual(
            { expires: output.expires, headers: output.headers },
            { expires: 0, headers: { "content-type": "application/json" } },
        );
    });
}
test("integration: editor initialization does not generate browser-request tokens", () => {
    const app = server();
    assert.deepEqual(app.tokenContexts, []);
});
test("integration: Session generates tokens only in the browser request context", () => {
    const app = server();
    app.request({}, "GET", "Session");
    assert.deepEqual(app.tokenContexts, [true]);
});
test("integration: selected-site Delivery lookup uses the governed CDA service identity", () => {
    const app = server();
    app.request(csrf);
    assert.deepEqual(app.serviceIDs, ["contentful.cda.api"]);
});
test("integration: Session bootstrap uses same-origin cookies with no cache or redirects", async (t) => {
    const ui = browser(() => response(page([summary("saved")])));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    const session = ui.sessionRequests[0];
    assert.deepEqual(
        {
            url: session.url,
            credentials: session.options!.credentials,
            redirect: session.options!.redirect,
            cache: session.options!.cache,
            header: new Headers(session.options!.headers).get("X-Requested-With"),
        },
        {
            url: "https://bm.example/ContentfulPicker-Session",
            credentials: "same-origin",
            redirect: "error",
            cache: "no-store",
            header: "XMLHttpRequest",
        },
    );
});
