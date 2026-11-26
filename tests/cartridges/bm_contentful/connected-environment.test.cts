import { test, type TestContext } from "node:test";
import assert = require("node:assert/strict");
import { page, model, tick } from "./helpers/configuration-page.fixture.cjs";
async function ready(t: TestContext) {
    const h = page();
    t.after(() => h.dom.window.close());
    await tick();
    return h;
}

for (const row of [
    {
        name: "Delivery",
        kind: "delivery",
        uuid: "delivery-uuid",
    },
    {
        name: "Preview",
        kind: "preview",
        uuid: "preview-uuid",
    },
]) {
    test(`${row.name} key card links to its native credential editor`, async (t) => {
        const h = await ready(t);
        assert.equal(
            h.document.querySelector<HTMLAnchorElement>(`[data-connected-key="${row.kind}"] a`)!.href,
            `https://bm.example/ServiceCredential-DisplayDetails?ServiceCredentialUUID=${row.uuid}`,
        );
    });
    test(`${row.name} key editor opens in a new window`, async (t) => {
        const h = await ready(t);
        assert.equal(
            h.document.querySelector(`[data-connected-key="${row.kind}"] a`)!.getAttribute("target"),
            "_blank",
        );
    });
    for (const status of [
        { name: "configured", isSet: true, text: "Configured", style: "cf-status--good", icon: "#key" },
        { name: "unconfigured", isSet: false, text: "Not Configured", style: "cf-status--neutral", icon: "#close" },
    ]) {
        test(`${row.name} key card displays the Status page's ${status.name} state`, async (t) => {
            const initial = model();
            initial.credentials.find((item) => item.kind === row.kind)!.isSet = status.isSet;
            const h = page({ initial });
            t.after(() => h.dom.window.close());
            await tick();
            assert.equal(
                h.document.querySelector(`[data-connected-key="${row.kind}"] .cf-status`)!.textContent!.trim(),
                status.text,
            );
        });
        test(`${row.name} key card uses the Status page's ${status.name} indicator`, async (t) => {
            const initial = model();
            initial.credentials.find((item) => item.kind === row.kind)!.isSet = status.isSet;
            const h = page({ initial });
            t.after(() => h.dom.window.close());
            await tick();
            assert.equal(
                h.document
                    .querySelector(`[data-connected-key="${row.kind}"] .${status.style} use`)!
                    .getAttribute("href")!
                    .endsWith(status.icon),
                true,
            );
        });
    }
}
