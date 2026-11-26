import assert = require("node:assert/strict");
import { test } from "node:test";
import { loadModule } from "../../helpers/deployed-module.cjs";
import { fixtureRequire } from "../../helpers/environment.cjs";
const { valid, invalid } = fixtureRequire("./helpers/preview-settings-cases.cjs") as {
    valid: {
        name: string;
        preferences: Record<string, unknown>;
        expected: { inspector: boolean; editorOrigin: string };
    }[];
    invalid: { name: string; origin: string }[];
};
for (const { name, preferences, expected } of valid) {
    test(`B2C Commerce preview settings resolve ${name}`, () => {
        const api = loadModule("cartridges/site_cartridges/int_contentful/cartridge/scripts/previewSettings.js");
        assert.deepEqual(JSON.parse(JSON.stringify(api.resolve({ ...preferences }))), expected);
    });
}
for (const { name, origin } of invalid) {
    test(`B2C Commerce preview settings reject ${name}`, () => {
        const api = loadModule("cartridges/site_cartridges/int_contentful/cartridge/scripts/previewSettings.js");
        assert.throws(() => api.resolve({ contentfulPreviewEditorOrigin: origin }), /Invalid Contentful editor origin/);
    });
}
