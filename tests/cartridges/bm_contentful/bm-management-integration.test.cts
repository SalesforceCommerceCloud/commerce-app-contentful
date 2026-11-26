import { test } from "node:test";
import assert = require("node:assert/strict");
import { configurationSave } from "./helpers/configuration-save.integration.fixture.cjs";

test("integration: saving configuration preserves unrelated site settings", () => {
    const h = configurationSave();
    h.save({ contentfulSpaceId: "updated" });
    assert.equal(h.values.A.unrelated, "keep");
});
test("integration: browser site identifiers cannot redirect persistence away from the BM selection", () => {
    const h = configurationSave({ selected: "B" });
    h.save({ SelectedSiteID: "A", contentfulSpaceId: "updated" });
    assert.equal(h.values.A.contentfulSpaceId, "space-a");
});
test("integration: configuration writes use the selected merchant site's preferences", () => {
    const h = configurationSave({ selected: "B" });
    h.save({ contentfulSpaceId: "updated" });
    assert.equal(h.values.B.contentfulSpaceId, "updated");
});
test("integration: organization-site requests cannot write merchant preferences", () => {
    const h = configurationSave({ selected: "Sites-Site" });
    h.save({ contentfulSpaceId: "updated" });
    assert.equal(h.values.A.contentfulSpaceId, "space-a");
});
test("integration: the saved view shows the freshly persisted connection", () => {
    const h = configurationSave();
    const view = h.save({ contentfulSpaceId: "updated" });
    assert.equal(view.fields!.find((field) => field.id === "contentfulSpaceId")!.value, "updated");
});
test("integration: a saved view receives a fresh CSRF token", () => {
    const h = configurationSave();
    const initial = h.start();
    assert.notEqual(h.save().csrf!.token, initial.csrf!.token);
});

test("integration: ignored preview-secret parameters are not persisted", () => {
    const h = configurationSave();
    h.save({ contentfulPreviewSecret: "private-access-secret", contentfulPreviewSecretClear: "true" });
    assert.equal(Object.hasOwn(h.values.A, "contentfulPreviewSecret"), false);
});
test("integration: ignored preview-secret parameters never enter the saved view", () => {
    const h = configurationSave();
    assert.doesNotMatch(
        JSON.stringify(h.save({ contentfulPreviewSecret: "private-access-secret" })),
        /private-access-secret/,
    );
});
test("integration: a rejected non-secret write rolls back earlier preferences", () => {
    const h = configurationSave({ reject: "contentfulPreviewInspector" });
    h.save({ contentfulSpaceId: "updated", contentfulPreviewInspector: "true" });
    assert.equal(h.values.A.contentfulSpaceId, "space-a");
});
