import { test } from "node:test";
import assert = require("node:assert/strict");
import { composed } from "./helpers/editor-init.fixture.cjs";

for (const [media, expectedKeys] of [
    ["image", ["localization", "locale", "dialog", "sessionUrl", "searchUrl", "csrf"]],
    ["video", ["localization", "locale", "dialog", "sessionUrl", "searchUrl", "csrf", "mediaType"]],
] as const) {
    test(`integration: ${media} trigger and native dialog use the same search endpoint`, () => {
        const h = composed(media);
        assert.equal(h.trigger.configuration.get("searchUrl"), h.dialog.configuration.get("searchUrl"));
    });
    test(`integration: composed ${media} editor exposes only supported configuration keys`, () => {
        const h = composed(media);
        assert.deepEqual([...h.trigger.configuration.keys()].sort(), [...expectedKeys].sort());
    });
    test(`integration: ${media} trigger registers a real initialized native dialog`, () => {
        const h = composed(media);
        assert.equal(h.dialog.configuration.get("dialog"), true);
    });
}
