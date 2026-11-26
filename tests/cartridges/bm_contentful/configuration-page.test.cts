import { test, type TestContext } from "node:test";
import assert = require("node:assert/strict");
import { page, model, tick, type PageOptions } from "./helpers/configuration-page.fixture.cjs";
async function mounted(t: TestContext, options: PageOptions = {}) {
    const app = page(options);
    t.after(() => app.dom.window.close());
    await tick();
    return app;
}
type App = ReturnType<typeof page>;
const input = (app: App, id: string) => app.document.getElementById(id) as HTMLInputElement;
async function edit(app: App, id: string, value: string) {
    input(app, id).value = value;
    input(app, id).dispatchEvent(new app.dom.window.Event("input"));
    await app.update();
}
async function submit(app: App) {
    app.document.querySelector("form")!.dispatchEvent(new app.dom.window.Event("submit", { cancelable: true }));
    await tick();
}
async function select(app: App) {
    input(app, "cf-setup-space").value = "space";
    input(app, "cf-setup-space").dispatchEvent(new app.dom.window.Event("change"));
    await tick();
    input(app, "cf-setup-key").value = "key";
    input(app, "cf-setup-key").dispatchEvent(new app.dom.window.Event("change"));
    await app.update();
    input(app, "cf-setup-environment").value = "master";
    input(app, "cf-setup-environment").dispatchEvent(new app.dom.window.Event("change"));
    await app.update();
}
async function guidedSave(app: App) {
    app.document.querySelector<HTMLButtonElement>("[data-setup-save]")!.click();
    await tick();
}

for (const { name, id, value } of [
    { name: "text draft", id: "contentfulSpaceId", value: "changed-space" },
    { name: "numeric draft", id: "contentfulReferenceDepth", value: "7" },
]) {
    test(`manual save submits the ${name}`, async (t) => {
        const app = await mounted(t);
        await edit(app, id, value);
        await submit(app);
        assert.equal(app.calls.find((call) => call.url.endsWith("/save"))!.params[id], value);
    });
}
test("manual save sends the current CSRF token", async (t) => {
    const app = await mounted(t);
    await submit(app);
    assert.equal(app.calls.find((call) => call.url.endsWith("/save"))!.params.csrf_token, "csrf-value");
});
test("manual save displays verified persistence success", async (t) => {
    const app = await mounted(t);
    await submit(app);
    assert.match(app.document.querySelector(".slds-theme_success")!.textContent!, /Configuration saved/);
});
test("manual save submits the changed inspector checkbox", async (t) => {
    const app = await mounted(t);
    input(app, "contentfulPreviewInspector").click();
    await app.update();
    await submit(app);
    assert.equal(app.calls.find((call) => call.url.endsWith("/save"))!.params.contentfulPreviewInspector, "true");
});
test("a failed manual write renders the fixed server message", async (t) => {
    const app = await mounted(t, { save: () => ({ ...model(), saved: false, error: "Fixed validation" }) });
    await submit(app);
    assert.match(app.document.querySelector('[role="alert"]')!.textContent!, /Fixed validation/);
});
test("a failed manual write preserves non-secret drafts", async (t) => {
    const app = await mounted(t, { save: () => ({ ...model(), saved: false, error: "Fixed validation" }) });
    await edit(app, "contentfulSpaceId", "draft");
    await submit(app);
    assert.equal(input(app, "contentfulSpaceId").value, "draft");
});
test("a failed manual request displays safe reload guidance", async (t) => {
    const app = await mounted(t, { save: () => Promise.reject(new Error("private upstream content")) });
    await submit(app);
    assert.match(app.document.querySelector('[role="alert"]')!.textContent!, /request could not be verified/);
});
test("a non-editable page displays its site-selection error", async (t) => {
    const initial = model();
    delete initial.csrf;
    initial.fields = [];
    initial.error = "Select a site";
    const app = await mounted(t, { initial });
    assert.match(app.document.querySelector('[role="alert"]')!.textContent!, /Select a site/);
});
test("a non-editable page does not start Guided Setup", async (t) => {
    const initial = model();
    delete initial.csrf;
    initial.fields = [];
    const app = await mounted(t, { initial });
    assert.equal(app.calls.length, 0);
});
test("manual reset restores the saved text value", async (t) => {
    const app = await mounted(t);
    await edit(app, "contentfulSpaceId", "draft");
    app.document.querySelector("form")!.reset();
    await app.update();
    assert.equal(input(app, "contentfulSpaceId").value, "old-space");
});
test("manual reset restores the saved inspector flag", async (t) => {
    const app = await mounted(t, { initial: model({ contentfulPreviewInspector: true }) });
    input(app, "contentfulPreviewInspector").click();
    await app.update();
    app.document.querySelector("form")!.reset();
    await app.update();
    assert.equal(input(app, "contentfulPreviewInspector").checked, true);
});
test("field labels with HTML-looking text remain literal", async (t) => {
    const initial = model();
    initial.fields[0].label = "<img src=x onerror=bad>";
    const app = await mounted(t, { initial });
    assert.equal(
        app.document.querySelector('label[for="contentfulSpaceId"]')!.textContent!.trim(),
        "<img src=x onerror=bad>",
    );
});
test("a title with HTML-looking text creates no image", async (t) => {
    const initial = model();
    initial.messages["configuration.title"] = "<img src=x onerror=bad>";
    const app = await mounted(t, { initial });
    assert.equal(app.document.querySelector("img"), null);
});

for (const { name, change } of [
    {
        name: "wrong page",
        change: (value: Record<string, unknown>) => {
            value.page = "Status";
        },
    },
    {
        name: "missing CSRF",
        change: (value: Record<string, unknown>) => {
            delete value.csrf;
        },
    },
]) {
    test(`guided refresh rejects ${name} before replacing the model`, async (t) => {
        const app = await mounted(t, {
            refresh: () => {
                const value = { ...model() };
                change(value as unknown as Record<string, unknown>);
                return value;
            },
        });
        await select(app);
        await guidedSave(app);
        assert.match(
            app.document.querySelector("[data-setup-status-text]")!.textContent!,
            /connection was saved.*could not be refreshed/,
        );
    });
}
test("guided refresh rejects a null model", async (t) => {
    const app = await mounted(t, { refresh: () => null as unknown as ReturnType<typeof model> });
    await select(app);
    await guidedSave(app);
    assert.equal(app.document.querySelector<HTMLButtonElement>('form button[type="submit"]')!.disabled, true);
});
test("disconnect ignores a late manual-save result", async (t) => {
    let resolve!: (value: ReturnType<typeof model>) => void;
    const app = await mounted(t, {
        save: () =>
            new Promise((done) => {
                resolve = done;
            }),
    });
    app.document.querySelector("form")!.dispatchEvent(new app.dom.window.Event("submit", { cancelable: true }));
    await app.update();
    const root = app.document.querySelector("contentful-configuration")!;
    root.remove();
    resolve({ ...model(), saved: true });
    await tick();
    assert.equal(root.querySelector(".slds-theme_success"), null);
});
test("persisted pageshow resumes the server setup session", async (t) => {
    const app = await mounted(t);
    app.dom.window.dispatchEvent(new app.dom.window.Event("pagehide"));
    await app.update();
    app.dom.window.dispatchEvent(new app.dom.window.PageTransitionEvent("pageshow", { persisted: true }));
    await tick();
    assert.equal(app.calls.filter((call) => call.params.action === "resume").length, 2);
});
test("a stale Data failure does not overwrite a resumed flow", async (t) => {
    let reject!: (reason: Error) => void;
    const app = await mounted(t, {
        refresh: () =>
            new Promise((_, fail) => {
                reject = fail;
            }),
    });
    await select(app);
    app.document.querySelector<HTMLButtonElement>("[data-setup-save]")!.click();
    await tick();
    app.dom.window.dispatchEvent(new app.dom.window.Event("pagehide"));
    app.dom.window.dispatchEvent(new app.dom.window.PageTransitionEvent("pageshow", { persisted: true }));
    await tick();
    reject(new Error("Old Data request failed"));
    await tick();
    assert.equal(app.document.querySelector<HTMLButtonElement>('form button[type="submit"]')!.disabled, false);
});

test("Guided Setup has no Preview API opt-out control", async (t) => {
    const app = await mounted(t);
    assert.equal(app.document.querySelector("#cf-setup-preview"), null);
});
test("a closed manual disclosure remains closed after guided refresh", async (t) => {
    const app = await mounted(t);
    const details = app.document.querySelector<HTMLDetailsElement>('details[aria-labelledby="RenderingHeading"]')!;
    details.open = true;
    details.dispatchEvent(new app.dom.window.Event("toggle"));
    details.open = false;
    details.dispatchEvent(new app.dom.window.Event("toggle"));
    await select(app);
    await guidedSave(app);
    assert.equal(details.open, false);
});
test("pagehide between clipboard completion and copy notification rendering suppresses its popover", async (t) => {
    const initial = model();
    const app = await mounted(t, { initial });
    await select(app);
    await guidedSave(app);
    Object.defineProperty(app.dom.window.navigator, "clipboard", { value: { writeText: () => Promise.resolve() } });
    app.document.querySelector<HTMLButtonElement>("[data-setup-copy]")!.click();
    await Promise.resolve();
    app.dom.window.dispatchEvent(new app.dom.window.Event("pagehide"));
    await tick();
    assert.equal(
        app.popovers.some((event) => event.method === "show"),
        false,
    );
});
test("a page without CSRF renders no editable form", async (t) => {
    const initial = model();
    delete initial.csrf;
    initial.fields = [];
    const app = await mounted(t, { initial });
    assert.equal(app.document.querySelector("form"), null);
});

test("guided refresh explicitly requests JSON data with GET", async (t) => {
    const app = await mounted(t);
    await select(app);
    await guidedSave(app);
    assert.equal(app.calls.find((call) => call.url.endsWith("/configuration-data"))!.options.method, "GET");
});
test("disconnect during copy notification rendering cannot reopen the copy popover", async (t) => {
    const initial = model();
    const app = await mounted(t, { initial });
    await select(app);
    await guidedSave(app);
    const root = app.document.querySelector("contentful-configuration")!;
    const observer = new app.dom.window.MutationObserver(() => root.remove());
    t.after(() => observer.disconnect());
    observer.observe(root, {
        childList: true,
        subtree: true,
    });
    Object.defineProperty(app.dom.window.navigator, "clipboard", { value: { writeText: () => Promise.resolve() } });
    app.document.querySelector<HTMLButtonElement>("[data-setup-copy]")!.click();
    await tick();
    assert.equal(root.isConnected, false);
    assert.equal(
        app.popovers.some((event) => event.method === "show"),
        false,
    );
});

test("manual save displays the server's site-selection error without CSRF", async (t) => {
    const app = await mounted(t, {
        save: () => {
            const value = model();
            delete value.csrf;
            value.fields = [];
            value.error = "Select a merchant site";
            return value;
        },
    });
    await submit(app);
    assert.match(app.document.querySelector('[role="alert"]')!.textContent!, /Select a merchant site/);
});
test("manual save removes stale controls when the selected site becomes unavailable", async (t) => {
    const app = await mounted(t, {
        save: () => {
            const value = model();
            delete value.csrf;
            value.fields = [];
            value.error = "Select a merchant site";
            return value;
        },
    });
    assert.ok(app.document.querySelector("form"));
    await submit(app);
    assert.equal(app.document.querySelector("form"), null);
});
