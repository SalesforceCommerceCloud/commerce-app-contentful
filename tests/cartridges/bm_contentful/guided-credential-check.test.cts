import { test } from "node:test";
import assert = require("node:assert/strict");
import { harness } from "./helpers/guided-setup.fixture.cjs";
for (const row of [
    { name: "Delivery", kind: "delivery", preview: false },
    { name: "Preview", kind: "preview", preview: true },
]) {
    test(`${row.name} credential checks do not require a PAT session`, () => {
        const h = harness();
        assert.equal(h.request("checkCredential", { expectedSiteId: "A", kind: row.kind }).status, 200);
    });
    test(`${row.name} credential checks use the selected site's Status probe`, () => {
        const h = harness();
        h.setSite("B");
        h.request("checkCredential", { expectedSiteId: "B", kind: row.kind, siteId: "A", credentialId: "attacker" });
        assert.deepEqual(h.probes, [{ site: "B", preview: row.preview }]);
    });
}
for (const state of ["connected", "notConfigured", "unavailable"]) {
    test(`credential check returns the Status ${state} result`, () => {
        const h = harness();
        h.setProbe({ mode: "Delivery", state, detail: "Safe status" });
        assert.deepEqual(h.request("checkCredential", { expectedSiteId: "A", kind: "delivery" }).body, {
            mode: "Delivery",
            state,
            detail: "Safe status",
            isSet: false,
        });
    });
}
test("credential checks reject unsupported kinds before probing", () => {
    const h = harness();
    h.request("checkCredential", { expectedSiteId: "A", kind: "custom" });
    assert.deepEqual(h.probes, []);
});
test("credential checks require CSRF", () => {
    const h = harness();
    h.setCsrf(false);
    assert.equal(h.request("checkCredential", { expectedSiteId: "A", kind: "delivery" }).status, 403);
});
test("credential checks require authentication", () => {
    const h = harness();
    h.session.userAuthenticated = false;
    assert.equal(h.request("checkCredential", { expectedSiteId: "A", kind: "delivery" }).status, 403);
});
test("credential checks require POST", () => {
    const h = harness();
    assert.equal(h.request("checkCredential", { expectedSiteId: "A", kind: "delivery" }, "GET").status, 403);
});

test("a credential check rejects a stale page's site context", () => {
    const h = harness();
    h.setSite("B");
    assert.equal(h.request("checkCredential", { kind: "delivery", expectedSiteId: "A" }).body.code, "site_changed");
});
test("a stale page cannot probe another site's credential", () => {
    const h = harness();
    h.setSite("B");
    h.request("checkCredential", { kind: "delivery", expectedSiteId: "A" });
    assert.deepEqual(h.probes, []);
});
