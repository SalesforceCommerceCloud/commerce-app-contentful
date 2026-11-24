import { test } from "node:test";
import assert = require("node:assert/strict");
import { page, model, tick } from "./helpers/configuration-page.fixture.cjs";

for (const section of ["Connection", "LivePreview", "Rendering"]) {
    test(`${section} disclosure starts closed`, async (t) => {
        const app = page();
        t.after(() => app.dom.window.close());
        await tick();
        assert.equal(
            app.document.querySelector<HTMLDetailsElement>(`details[aria-labelledby="${section}Heading"]`)!.open,
            false,
        );
    });
}
for (const { name, enabled, submitted } of [
    { name: "enabled", enabled: true, submitted: "true" },
    { name: "disabled", enabled: false, submitted: null },
]) {
    test(`inspector renders ${name}`, async (t) => {
        const app = page({ initial: model({ contentfulPreviewInspector: enabled }) });
        t.after(() => app.dom.window.close());
        await tick();
        assert.equal(app.document.querySelector<HTMLInputElement>("#contentfulPreviewInspector")!.checked, enabled);
    });
    test(`inspector submits ${name}`, async (t) => {
        const app = page({ initial: model({ contentfulPreviewInspector: enabled }) });
        t.after(() => app.dom.window.close());
        await tick();
        assert.equal(
            new app.dom.window.FormData(app.document.querySelector("form")!).get("contentfulPreviewInspector"),
            submitted,
        );
    });
    test(`inspector ${name} links to its description`, async (t) => {
        const app = page({ initial: model({ contentfulPreviewInspector: enabled }) });
        t.after(() => app.dom.window.close());
        await tick();
        assert.equal(
            app.document.querySelector("#contentfulPreviewInspector")!.getAttribute("aria-describedby"),
            "contentfulPreviewInspectorDescription",
        );
    });
}

for (const { name, value } of [
    { name: "quotes", value: `A "double" and 'single' quote` },
    { name: "ampersands", value: "A & B &quot; C" },
    { name: "HTML-looking text", value: '</contentful-configuration><img src=x onerror="bad">' },
    { name: "line breaks and Unicode", value: "First\nSecond — 日本語" },
]) {
    test(`element initialization preserves ${name}`, async (t) => {
        const initial = model();
        initial.messages["configuration.title"] = value;
        const app = page({ initial });
        t.after(() => app.dom.window.close());
        await tick();
        assert.equal(app.document.querySelector("h1")!.textContent, value);
    });
}
test("reconnecting Configuration preserves the current field draft", async (t) => {
    const app = page();
    t.after(() => app.dom.window.close());
    await tick();
    const input = app.document.querySelector<HTMLInputElement>("#contentfulSpaceId")!;
    input.value = "pending draft";
    input.dispatchEvent(new app.dom.window.Event("input"));
    await app.update();
    const element = app.document.querySelector("contentful-configuration")!;
    assert.equal(element.hasAttribute("data-initial-model"), false);
    element.remove();
    app.document.body.append(element);
    await tick();
    assert.equal(app.document.querySelector<HTMLInputElement>("#contentfulSpaceId")!.value, "pending draft");
});
test("the configuration form contains no password inputs", async (t) => {
    const app = page();
    t.after(() => app.dom.window.close());
    await tick();
    assert.equal(app.document.querySelectorAll('form input[type="password"]').length, 0);
});
