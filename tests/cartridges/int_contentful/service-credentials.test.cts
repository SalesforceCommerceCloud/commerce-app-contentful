import { test } from "node:test";
import assert = require("node:assert/strict");
import { loadModule, type CartridgeFiles } from "../../helpers/deployed-module.cjs";
import { mockSite } from "../../helpers/typed-cartridge.cjs";
const file =
    "cartridges/site_cartridges/int_contentful/cartridge/scripts/services/credentials.js" satisfies keyof CartridgeFiles;
function fixture(missing = false) {
    const selected: string[] = [];
    const logs: unknown[][] = [];
    const credential = { getPassword: () => "private-token" };
    const api = loadModule(
        file,
        {},
        {
            "../diagnostics": { log: (...args: unknown[]) => logs.push(args), errorType: () => "Error" },
            "dw/svc/LocalServiceRegistry": {
                createService: () => ({
                    setCredentialID: (id: string) => {
                        selected.push(id);
                        if (missing) {
                            throw new Error("unsafe secret");
                        }
                    },
                    getConfiguration: () => ({ getCredential: () => credential }),
                }),
            },
        },
    );
    const site = mockSite({ getID: () => "Brand_US", getPreferences: () => ({ getCustom: () => ({}) }) });
    return { api, site, selected, logs, credential };
}
for (const row of [
    { name: "Delivery", kind: "delivery", id: "contentful.Brand_US.delivery" },
    { name: "Preview", kind: "preview", id: "contentful.Brand_US.preview" },
] as const) {
    test(`resolves the ${row.name} credential ID from the trusted site ID`, () => {
        const h = fixture();
        assert.equal(h.api.id(h.site, row.kind), row.id);
    });
    test(`selects the ${row.name} credential on the shared service`, () => {
        const h = fixture();
        h.api.get(h.site, row.kind);
        assert.deepEqual(h.selected, [row.id]);
    });
    test(`returns the selected ${row.name} native credential`, () => {
        const h = fixture();
        assert.equal(h.api.get(h.site, row.kind), h.credential);
    });
}
test("a missing CAP credential is unconfigured", () => {
    const h = fixture(true);
    assert.equal(h.api.get(h.site, "delivery"), null);
});
test("credential lookup failures never log native exception text", () => {
    const h = fixture(true);
    h.api.get(h.site, "delivery");
    assert.deepEqual(JSON.parse(JSON.stringify(h.logs)), [["warn", "credential.unavailable", { errorType: "Error" }]]);
});
