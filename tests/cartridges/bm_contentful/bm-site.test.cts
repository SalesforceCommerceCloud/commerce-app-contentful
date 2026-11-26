import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import { cartridge } from "../../helpers/typed-cartridge.cjs";

function fixture(currentId: string, merchantIds = ["merchant-A", "merchant-B"]) {
    const current = { getID: () => currentId };
    const api = cartridge({
        "dw/system/Site": {
            getCurrent: () => current,
            getAllSites: () => ({ toArray: () => merchantIds.map((id) => ({ getID: () => id })) }),
        },
    }).load("site");
    return { api, current };
}

describe("site.getSelectedSite", () => {
    for (const id of ["merchant-A", "merchant-B"]) {
        test(`returns the native current site when ${id} is a merchant site`, () => {
            const h = fixture(id);
            assert.equal(h.api.getSelectedSite(), h.current);
        });
    }
    test("excludes BM's organization site", () => {
        assert.equal(fixture("Sites-Site").api.getSelectedSite(), null);
    });
    test("excludes a current site absent from the merchant-site collection", () => {
        assert.equal(fixture("unavailable").api.getSelectedSite(), null);
    });
    test("returns null when there are no merchant sites", () => {
        assert.equal(fixture("Sites-Site", []).api.getSelectedSite(), null);
    });
});
