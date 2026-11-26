import assert = require("node:assert/strict");
import { test, type TestContext } from "node:test";
import { page, tick, model } from "./helpers/configuration-page.fixture.cjs";

async function entered(t: TestContext, value: string) {
    const h = page({ disconnected: true });
    t.after(() => h.dom.window.close());
    await tick();
    const input = h.document.querySelector<HTMLInputElement>("[data-setup-pat]")!;
    input.value = value;
    input.dispatchEvent(new h.dom.window.Event("input"));
    await h.update();
    return { ...h, input };
}

for (const { name, value } of [
    { name: "empty", value: "" },
    { name: "spaces only", value: "   " },
    { name: "tabs only", value: "\t\t" },
    { name: "Unicode whitespace only", value: "\u00a0\u2003" },
]) {
    test(`${name} PAT fails native input validation`, async (t) => {
        const h = await entered(t, value);
        assert.equal(h.input.checkValidity(), false);
    });
    test(`${name} PAT disables Connect`, async (t) => {
        const h = await entered(t, value);
        assert.equal(h.document.querySelector<HTMLButtonElement>("[data-setup-connect-button]")!.disabled, true);
    });
    test(`${name} PAT shows field guidance when editing finishes`, async (t) => {
        const h = await entered(t, value);
        h.input.dispatchEvent(new h.dom.window.Event("change"));
        await h.update();
        assert.equal(
            h.document.querySelector("[data-setup-pat-error]")!.textContent,
            model().messages["setup.patRequired"],
        );
    });
    test(`${name} PAT cannot be submitted through Enter`, async (t) => {
        const h = await entered(t, value);
        h.input.dispatchEvent(new h.dom.window.KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
        await tick();
        assert.equal(
            h.calls.some((call) => call.params.action === "connect"),
            false,
        );
    });
    test(`a PAT changed to ${name} before submission cannot start a request`, async (t) => {
        const h = await entered(t, "temporary-pat");
        h.input.value = value;
        h.document.querySelector<HTMLButtonElement>("[data-setup-connect-button]")!.click();
        await tick();
        assert.equal(
            h.calls.some((call) => call.params.action === "connect"),
            false,
        );
    });
}

test("submission of an empty PAT reports the field validation failure", async (t) => {
    const h = await entered(t, "temporary-pat");
    h.input.value = "";
    h.document.querySelector<HTMLButtonElement>("[data-setup-connect-button]")!.click();
    await h.update();
    assert.equal(
        h.document.querySelector("[data-setup-pat-error]")!.textContent,
        model().messages["setup.patRequired"],
    );
});
for (const { name, value } of [
    { name: "nonblank", value: "opaque:token/+_-=" },
    { name: "surrounded by whitespace", value: "  opaque-token  " },
]) {
    test(`${name} PAT passes required/nonblank input validation`, async (t) => {
        const h = await entered(t, value);
        assert.equal(h.input.checkValidity(), true);
    });
    test(`${name} PAT enables Connect`, async (t) => {
        const h = await entered(t, value);
        assert.equal(h.document.querySelector<HTMLButtonElement>("[data-setup-connect-button]")!.disabled, false);
    });
}
test("finishing a corrected PAT edit clears required-field feedback", async (t) => {
    const h = await entered(t, "   ");
    h.input.dispatchEvent(new h.dom.window.Event("change"));
    await h.update();
    h.input.value = "replacement-pat";
    h.input.dispatchEvent(new h.dom.window.Event("change"));
    await h.update();
    assert.equal(h.document.querySelector("[data-setup-pat-error]"), null);
});
