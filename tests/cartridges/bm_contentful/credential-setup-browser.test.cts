import { test, type TestContext } from "node:test";
import assert = require("node:assert/strict");
import { page, model, tick, type PageOptions } from "./helpers/configuration-page.fixture.cjs";
const targets = [
    {
        kind: "delivery" as const,
        url: "https://bm.example/credential/delivery",
        isSet: false,
        token: "new-delivery-token",
    },
    {
        kind: "preview" as const,
        url: "https://bm.example/credential/preview",
        isSet: false,
        token: "new-preview-token",
    },
];
async function saved(
    t: TestContext,
    options: PageOptions = {},
    credentialState: { missing?: boolean; isSet?: boolean } = {},
) {
    const h = page(options);
    t.after(() => h.dom.window.close());
    const copied: string[] = [];
    const opened: unknown[][] = [];
    let popupDocument: { URL: string; readyState: DocumentReadyState } = { URL: "about:blank", readyState: "complete" };
    let crossOrigin = false;
    const popup = {
        closed: false,
        get document() {
            if (crossOrigin) {
                throw new Error("Cross-origin document access");
            }
            return popupDocument;
        },
    };
    let blocked = false;
    Object.defineProperty(h.dom.window.navigator, "clipboard", {
        configurable: true,
        value: {
            writeText: async (text: string) => {
                copied.push(text);
            },
        },
    });
    Object.assign(h.dom.window, {
        open: (...args: unknown[]) => {
            opened.push(args);
            popup.closed = false;
            popupDocument = { URL: String(args[0]), readyState: "complete" };
            return blocked ? null : popup;
        },
    });
    await tick();
    for (const [selector, value] of [
        ["#cf-setup-space", "space"],
        ["#cf-setup-key", "key"],
        ["#cf-setup-environment", "master"],
    ]) {
        const select = h.document.querySelector<HTMLSelectElement>(selector)!;
        select.value = value;
        select.dispatchEvent(new h.dom.window.Event("change"));
        await tick();
    }
    h.setExport({
        snippet: 'CONTENTFUL_CDA_TOKEN="new-delivery-token"',
        credentials: targets.map((target) => ({
            ...target,
            url: credentialState.missing ? "" : target.url,
            isSet: credentialState.isSet ?? target.isSet,
        })),
    });
    h.document.querySelector<HTMLButtonElement>("[data-setup-save]")!.click();
    await tick();
    const edit = (kind = "delivery") =>
        h.document.querySelector<HTMLAnchorElement>(`[data-credential="${kind}"] a`)!.click();
    return {
        ...h,
        copied,
        opened,
        popup,
        blockPopup: () => {
            blocked = true;
        },
        edit,
        navigate: (readyState: DocumentReadyState = "complete", url = popupDocument.URL) => {
            popupDocument = { URL: url, readyState };
        },
        finishLoad: () => {
            popupDocument.readyState = "complete";
        },
        setCrossOrigin: (value: boolean) => {
            crossOrigin = value;
        },
        validateOnClose: (kind = "delivery") => {
            edit(kind);
            popup.closed = true;
            h.runTimers();
        },
    };
}
for (const row of targets) {
    test(`Guided setup displays the discovered ${row.kind} token`, async (t) => {
        const h = await saved(t);
        assert.equal(h.document.querySelector(`#cf-credential-${row.kind}-token`)!.textContent, row.token);
    });
    test(`${row.kind} token Copy button copies only that token`, async (t) => {
        const h = await saved(t);
        h.document.querySelector<HTMLButtonElement>(`#cf-credential-${row.kind}-copy`)!.click();
        await tick();
        assert.deepEqual(h.copied, [row.token]);
    });
    test(`${row.kind} edit link automatically copies its token`, async (t) => {
        const h = await saved(t);
        h.edit(row.kind);
        await tick();
        assert.deepEqual(h.copied, [row.token]);
    });
    test(`${row.kind} edit link opens its native editor as a popup`, async (t) => {
        const h = await saved(t);
        h.edit(row.kind);
        assert.deepEqual(h.opened, [[row.url, `contentful-${row.kind}`, "popup,width=1000,height=760"]]);
    });
    test(`closing the ${row.kind} popup checks that saved credential`, async (t) => {
        const h = await saved(t);
        h.edit(row.kind);
        h.popup.closed = true;
        h.runTimers();
        await tick();
        assert.equal(h.calls.find((call) => call.params.action === "checkCredential")!.params.kind, row.kind);
    });
    test(`successful ${row.kind} check shows a green success indicator`, async (t) => {
        const h = await saved(t);
        h.validateOnClose(row.kind);
        await tick();
        assert.equal(h.document.querySelectorAll(`[data-credential="${row.kind}"] .cf-status--good svg`).length, 1);
    });
}
test("an open credential popup continues polling without probing Contentful", async (t) => {
    const h = await saved(t);
    h.edit();
    h.runTimers();
    assert.equal(
        h.calls.some((call) => call.params.action === "checkCredential"),
        false,
    );
});
test("a popup can close after an earlier poll", async (t) => {
    const h = await saved(t);
    h.edit();
    h.runTimers();
    h.popup.closed = true;
    h.runTimers();
    await tick();
    assert.equal(h.calls.filter((call) => call.params.action === "checkCredential").length, 1);
});
test("a blocked popup gives recovery instructions", async (t) => {
    const h = await saved(t);
    h.blockPopup();
    h.edit();
    await tick();
    assert.match(h.document.querySelector("[data-setup-status-text]")!.textContent!, /window was blocked/);
});
test("missing credentials display installation guidance", async (t) => {
    const h = await saved(t, {}, { missing: true });
    assert.match(
        h.document.querySelector('[data-credential="delivery"]')!.textContent!,
        /Service credential not found/,
    );
});
for (const state of ["notConfigured", "unavailable"]) {
    test(`${state} credential check never displays a success indicator`, async (t) => {
        const h = await saved(t, { check: () => ({ state, detail: "Not connected" }) });
        h.validateOnClose();
        await tick();
        assert.equal(h.document.querySelectorAll('[data-credential="delivery"] .cf-status--good').length, 0);
    });
}
test("page departure removes displayed credential tokens synchronously", async (t) => {
    const h = await saved(t);
    h.edit();
    h.dom.window.dispatchEvent(new h.dom.window.Event("pagehide"));
    assert.doesNotMatch(h.document.body.textContent!, /new-delivery-token|new-preview-token/);
});
test("page departure stops popup closure checks", async (t) => {
    const h = await saved(t);
    h.edit();
    h.dom.window.dispatchEvent(new h.dom.window.Event("pagehide"));
    h.popup.closed = true;
    h.runTimers();
    await tick();
    assert.equal(
        h.calls.some((call) => call.params.action === "checkCredential"),
        false,
    );
});
test("failed clipboard access selects the credential token for manual copying", async (t) => {
    const h = await saved(t);
    Object.defineProperty(h.dom.window.navigator, "clipboard", { value: undefined });
    h.edit();
    await tick();
    assert.equal(h.dom.window.getSelection()!.toString(), "new-delivery-token");
});
test("a pending credential check cannot restore a token after departure", async (t) => {
    let resolve!: (value: { state: string; detail: string }) => void;
    const h = await saved(t, {
        check: () =>
            new Promise((done) => {
                resolve = done;
            }),
    });
    h.validateOnClose();
    await tick();
    h.dom.window.dispatchEvent(new h.dom.window.Event("pagehide"));
    resolve({ state: "connected", detail: "Connected" });
    await tick();
    assert.doesNotMatch(h.document.body.textContent!, /new-delivery-token|new-preview-token/);
});
test("popup closure queues final validation after a navigation check completes", async (t) => {
    let resolve!: (value: { state: string; detail: string; isSet: boolean }) => void;
    const pending = new Promise<{ state: string; detail: string; isSet: boolean }>((done) => {
        resolve = done;
    });
    const replies = [pending, Promise.resolve({ state: "connected", detail: "Connected", isSet: true })];
    const h = await saved(t, { check: () => replies.shift()! });
    h.edit();
    h.runTimers();
    h.navigate();
    h.runTimers();
    await tick();
    h.popup.closed = true;
    h.runTimers();
    resolve({ state: "connected", detail: "Connected", isSet: true });
    await tick();
    h.runTimers();
    await tick();
    assert.equal(h.calls.filter((call) => call.params.action === "checkCredential").length, 2);
});
test("Connected Environment identifies an unconfigured native credential", async (t) => {
    const initial = model();
    initial.credentials = [{ kind: "delivery", isSet: false, url: "" }];
    const h = page({ initial });
    t.after(() => h.dom.window.close());
    await tick();
    assert.match(
        h.document.querySelector("#ConnectionHeading")!.parentElement!.textContent!,
        /Service credential not found/,
    );
});

test("successful credential checks refresh the manual password-presence indicator", async (t) => {
    const initial = model();
    initial.credentials[0].isSet = false;
    const h = await saved(t, { refresh: () => initial });
    h.validateOnClose();
    await tick();
    assert.match(
        h.document.querySelector('[data-connected-key="delivery"] .cf-status')!.textContent!.trim(),
        /^Configured$/,
    );
});

test("credential checks bind to the Configuration model's site", async (t) => {
    const h = await saved(t);
    h.validateOnClose();
    await tick();
    assert.equal(h.calls.find((call) => call.params.action === "checkCredential")!.params.expectedSiteId, "A");
});
test("a selected-site change produces fixed reload guidance", async (t) => {
    const h = await saved(t, { failure: { action: "checkCredential", code: "site_changed" } });
    h.validateOnClose();
    await tick();
    assert.match(
        h.document.querySelector('[data-credential="delivery"] .cf-status')!.getAttribute("title")!,
        /Reopen Configuration/,
    );
});
test("a successful key-copy notification consistently says Copied!", async (t) => {
    const h = await saved(t);
    h.edit();
    await tick();
    assert.equal(h.document.querySelector("#cf-credential-delivery-copy-status")!.textContent, "Copied!");
});
test("failed key copying gives API-key-specific manual guidance", async (t) => {
    const h = await saved(t);
    Object.defineProperty(h.dom.window.navigator, "clipboard", { value: undefined });
    h.edit();
    await tick();
    assert.equal(
        h.document.querySelector("#cf-credential-delivery-copy-status")!.textContent,
        "Automatic copying is unavailable. Select and copy the API key below.",
    );
});

test("a configured native credential shows Configured before connectivity validation", async (t) => {
    const h = await saved(t, {}, { isSet: true });
    assert.equal(h.document.querySelector('[data-credential="delivery"] .cf-status span')!.textContent, "Configured");
});
test("the completion marker persists after credential validation", async (t) => {
    const h = await saved(t);
    h.validateOnClose();
    await tick();
    assert.equal(h.document.querySelector("[data-setup-completed]")!.textContent!.trim(), "Completed");
});

for (const kind of ["delivery", "preview"]) {
    test(`${kind} document reload validates the saved credential without closing the popup`, async (t) => {
        const h = await saved(t);
        h.edit(kind);
        h.runTimers();
        h.navigate();
        h.runTimers();
        await tick();
        assert.equal(h.calls.find((call) => call.params.action === "checkCredential")!.params.kind, kind);
    });
}
test("a new popup document is checked only after it finishes loading", async (t) => {
    const h = await saved(t);
    h.edit();
    h.runTimers();
    h.navigate("loading");
    h.runTimers();
    assert.equal(
        h.calls.some((call) => call.params.action === "checkCredential"),
        false,
    );
});
test("a pending document check starts when the same document finishes loading", async (t) => {
    const h = await saved(t);
    h.edit();
    h.runTimers();
    h.navigate("loading");
    h.runTimers();
    h.finishLoad();
    h.runTimers();
    await tick();
    assert.equal(h.calls.filter((call) => call.params.action === "checkCredential").length, 1);
});
test("unchanged loaded documents do not cause repeated checks", async (t) => {
    const h = await saved(t);
    h.edit();
    h.runTimers();
    h.navigate();
    h.runTimers();
    await tick();
    h.runTimers();
    await tick();
    assert.equal(h.calls.filter((call) => call.params.action === "checkCredential").length, 1);
});
test("the initial about:blank document is ignored", async (t) => {
    const h = await saved(t);
    h.edit();
    h.navigate("complete", "about:blank");
    h.runTimers();
    h.navigate("complete", targets[0].url);
    h.runTimers();
    assert.equal(
        h.calls.some((call) => call.params.action === "checkCredential"),
        false,
    );
});
test("temporary cross-origin access does not trigger a credential request", async (t) => {
    const h = await saved(t);
    h.edit();
    h.setCrossOrigin(true);
    h.runTimers();
    assert.equal(
        h.calls.some((call) => call.params.action === "checkCredential"),
        false,
    );
});
test("closure validates a credential even when popup document access is unavailable", async (t) => {
    const h = await saved(t);
    h.edit();
    h.setCrossOrigin(true);
    h.runTimers();
    h.popup.closed = true;
    h.runTimers();
    await tick();
    assert.equal(h.calls.filter((call) => call.params.action === "checkCredential").length, 1);
});
test("a pending automatic check shows Checking in its credential row", async (t) => {
    const h = await saved(t, { check: () => new Promise(() => {}) });
    h.validateOnClose();
    await tick();
    assert.equal(h.document.querySelector('[data-credential="delivery"] .cf-status span')!.textContent, "Checking…");
});
test("a failed automatic request replaces a previous Configured indicator with Credential error", async (t) => {
    const h = await saved(t, { failure: { action: "checkCredential", status: 503 } }, { isSet: true });
    h.validateOnClose();
    await tick();
    assert.equal(
        h.document.querySelector('[data-credential="delivery"] .cf-status--error span')!.textContent,
        "Credential error",
    );
});
test("automatic check transport failures direct the user to Contentful Status", async (t) => {
    const h = await saved(t, { failure: { action: "checkCredential", status: 503 } });
    h.validateOnClose();
    await tick();
    assert.match(
        h.document.querySelector('[data-credential="delivery"] .cf-status')!.getAttribute("title")!,
        /Open the Status page/,
    );
});
test("a late automatic request failure cannot restore credential rows after departure", async (t) => {
    let reject!: (reason: Error) => void;
    const h = await saved(t, {
        check: () =>
            new Promise((_, fail) => {
                reject = fail;
            }),
    });
    h.validateOnClose();
    await tick();
    h.dom.window.dispatchEvent(new h.dom.window.Event("pagehide"));
    reject(new Error("private response"));
    await tick();
    assert.equal(h.document.querySelectorAll("[data-credential]").length, 0);
});

test("credential status explanations are supplied as indicator tooltips", async (t) => {
    const h = await saved(t, { check: () => ({ state: "connected", detail: "Can read content models", isSet: true }) });
    h.validateOnClose();
    await tick();
    assert.equal(
        h.document.querySelector('[data-credential="delivery"] .cf-status')!.getAttribute("title"),
        "Can read content models",
    );
});
test("status explanations remain available in the indicator's accessible label", async (t) => {
    const h = await saved(t, { check: () => ({ state: "connected", detail: "Can read content models", isSet: true }) });
    h.validateOnClose();
    await tick();
    assert.equal(
        h.document.querySelector('[data-credential="delivery"] .cf-status')!.getAttribute("aria-label"),
        "Connected: Can read content models",
    );
});
test("Configured credentials report that an API key is present", async (t) => {
    const h = await saved(t, {}, { isSet: true });
    assert.equal(
        h.document.querySelector('[data-credential="delivery"] .cf-status')!.getAttribute("title"),
        "An API key is present.",
    );
});
