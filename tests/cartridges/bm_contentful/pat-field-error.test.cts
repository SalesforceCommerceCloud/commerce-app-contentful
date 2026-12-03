import assert = require("node:assert/strict");
import { test, type TestContext } from "node:test";
import { page, tick, model } from "./helpers/configuration-page.fixture.cjs";

type UI = ReturnType<typeof page>;
function pat(h: UI) {
    return h.document.querySelector<HTMLInputElement>("[data-setup-pat]")!;
}
async function rejected(t: TestContext, code: string) {
    const h = page({ disconnected: true, failure: { action: "connect", code } });
    t.after(() => h.dom.window.close());
    await new Promise<void>((resolve) => h.dom.window.addEventListener("pageshow", () => resolve(), { once: true }));
    pat(h).value = "rejected-pat-secret";
    pat(h).dispatchEvent(new h.dom.window.Event("input"));
    await h.update();
    h.document.querySelector<HTMLButtonElement>("[data-setup-connect-button]")!.click();
    await tick();
    return h;
}

for (const { name, code, messageKey } of [
    { name: "invalid PAT", code: "credential_invalid", messageKey: "setup.credentialInvalid" },
    { name: "Contentful-rejected PAT", code: "management_unauthorized", messageKey: "setup.managementUnauthorized" },
]) {
    test(`${name} displays localized feedback on the PAT field`, async (t) => {
        const h = await rejected(t, code);
        assert.equal(h.document.querySelector("#cf-setup-pat-error")!.textContent, model().messages[messageKey]);
    });
    test(`${name} marks the PAT control as invalid`, async (t) => {
        const h = await rejected(t, code);
        assert.equal(pat(h).getAttribute("aria-invalid"), "true");
    });
    test(`${name} associates its feedback with the PAT control`, async (t) => {
        const h = await rejected(t, code);
        assert.equal(pat(h).getAttribute("aria-describedby"), "cf-setup-pat-help cf-setup-pat-error");
    });
    test(`${name} applies the field error state`, async (t) => {
        const h = await rejected(t, code);
        assert.equal(pat(h).closest(".slds-form-element")!.classList.contains("slds-has-error"), true);
    });
    test(`${name} announces the field feedback`, async (t) => {
        const h = await rejected(t, code);
        assert.equal(h.document.querySelector("#cf-setup-pat-error")!.getAttribute("role"), "alert");
    });
    test(`${name} does not duplicate feedback in the section status`, async (t) => {
        const h = await rejected(t, code);
        assert.equal(h.document.querySelector("[data-setup-status]")!.textContent, "");
    });
}

test("editing a rejected PAT clears its field feedback", async (t) => {
    const h = await rejected(t, "credential_invalid");
    pat(h).value = "replacement-pat";
    pat(h).dispatchEvent(new h.dom.window.Event("input"));
    await h.update();
    assert.equal(h.document.querySelector("#cf-setup-pat-error"), null);
});
test("editing a rejected PAT removes the invalid accessibility state", async (t) => {
    const h = await rejected(t, "credential_invalid");
    pat(h).value = "replacement-pat";
    pat(h).dispatchEvent(new h.dom.window.Event("input"));
    await h.update();
    assert.equal(pat(h).hasAttribute("aria-invalid"), false);
});
test("editing a rejected PAT restores the ordinary help association", async (t) => {
    const h = await rejected(t, "credential_invalid");
    pat(h).value = "replacement-pat";
    pat(h).dispatchEvent(new h.dom.window.Event("input"));
    await h.update();
    assert.equal(pat(h).getAttribute("aria-describedby"), "cf-setup-pat-help");
});
test("page departure clears rejected PAT feedback", async (t) => {
    const h = await rejected(t, "credential_invalid");
    h.dom.window.dispatchEvent(new h.dom.window.Event("pagehide"));
    await h.update();
    assert.equal(h.document.querySelector("#cf-setup-pat-error"), null);
});
test("a non-PAT connection failure stays in the section status", async (t) => {
    const h = await rejected(t, "contentful_busy");
    assert.equal(
        h.document.querySelector("[data-setup-status]")!.textContent,
        model().messages["setup.contentfulBusy"],
    );
});
test("a non-PAT connection failure does not mark the PAT invalid", async (t) => {
    const h = await rejected(t, "contentful_busy");
    assert.equal(pat(h).hasAttribute("aria-invalid"), false);
});
