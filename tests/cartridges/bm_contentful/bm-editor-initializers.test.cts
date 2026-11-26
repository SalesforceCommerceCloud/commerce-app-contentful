import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import { initializer, plain } from "./helpers/editor-init.fixture.cjs";

describe(`entryPicker.init`, () => {
    test("initializes localization for the supplied editor", () => {
        const h = initializer("entryPicker");
        h.run();
        assert.deepEqual(h.calls.localizations, [h.native]);
    });
    test("sets the authenticated BM session endpoint", () => {
        const h = initializer("entryPicker");
        h.run();
        assert.equal(h.configuration.get("sessionUrl"), "https://bm.example/ContentfulPicker-Session");
    });
    test("sets its resource-specific search endpoint", () => {
        const h = initializer("entryPicker");
        h.run();
        assert.equal(h.configuration.get("searchUrl"), `https://bm.example/ContentfulPicker-Search`);
    });
    test("exposes only the CSRF parameter name", () => {
        const h = initializer("entryPicker");
        h.run();
        assert.deepEqual(plain(h.configuration.get("csrf")), { name: "csrf_name" });
    });
    test("does not generate browser-request tokens during initialization", () => {
        const h = initializer("entryPicker");
        h.run();
        assert.equal(h.calls.generatedTokens, 0);
    });
});

describe(`assetDialog.init`, () => {
    test("initializes localization for the supplied editor", () => {
        const h = initializer("assetDialog");
        h.run();
        assert.deepEqual(h.calls.localizations, [h.native]);
    });
    test("sets the authenticated BM session endpoint", () => {
        const h = initializer("assetDialog");
        h.run();
        assert.equal(h.configuration.get("sessionUrl"), "https://bm.example/ContentfulPicker-Session");
    });
    test("sets its resource-specific search endpoint", () => {
        const h = initializer("assetDialog");
        h.run();
        assert.equal(h.configuration.get("searchUrl"), `https://bm.example/ContentfulPicker-Assets`);
    });
    test("exposes only the CSRF parameter name", () => {
        const h = initializer("assetDialog");
        h.run();
        assert.deepEqual(plain(h.configuration.get("csrf")), { name: "csrf_name" });
    });
    test("does not generate browser-request tokens during initialization", () => {
        const h = initializer("assetDialog");
        h.run();
        assert.equal(h.calls.generatedTokens, 0);
    });

    test("identifies the editor as a native dialog", () => {
        const h = initializer("assetDialog");
        h.run();
        assert.equal(h.configuration.get("dialog"), true);
    });
});

describe("videoDialog.init", () => {
    test("delegates base configuration to the asset dialog", () => {
        const h = initializer("videoDialog");
        h.run();
        assert.deepEqual(h.calls.inherited, [h.native]);
    });
    test("selects video presentation", () => {
        const h = initializer("videoDialog");
        h.run();
        assert.equal(h.configuration.get("mediaType"), "video");
    });
    test("replaces the base search route with the video endpoint", () => {
        const h = initializer("videoDialog");
        h.run();
        assert.equal(h.configuration.get("searchUrl"), "https://bm.example/ContentfulPicker-Videos");
    });
});

for (const [name, dependency] of [
    ["assetPicker", "assetDialog"],
    ["videoPicker", "videoDialog"],
] as const) {
    describe(`${name}.init`, () => {
        test("delegates base configuration to its dialog", () => {
            const h = initializer(name);
            h.run();
            assert.deepEqual(h.calls.inherited, [h.native]);
        });
        test("identifies the editor as a compact property panel", () => {
            const h = initializer(name);
            h.run();
            assert.equal(h.configuration.get("dialog"), false);
        });
        test("requests its registered native dialog dependency", () => {
            const h = initializer(name);
            h.run();
            assert.equal(h.calls.dependencies[0].type, `contentful.${dependency}`);
        });
        test("requests the dialog without persisted custom configuration", () => {
            const h = initializer(name);
            h.run();
            assert.equal(h.calls.dependencies[0].config.size, 0);
        });
        test("registers the returned native dialog under the browser dependency name", () => {
            const h = initializer(name);
            h.run();
            assert.equal(h.dependencies.get("assetDialog"), h.dependency);
        });
    });
}

{
    const failure = "url";
    describe(`entryPicker.init failure`, () => {
        test("returns fixed retry guidance instead of the native exception", () => {
            const h = initializer("entryPicker", failure);
            h.run();
            assert.equal(
                h.configuration.get("error"),
                "The Contentful picker could not be initialized. Reload Page Designer.",
            );
        });
        test("records only selected safe error metadata", () => {
            const h = initializer("entryPicker", failure);
            h.run();
            assert.deepEqual(plain(h.calls.logs), [["error", "picker.init_failed", { errorType: "Error" }]]);
        });
        test("never serializes native exception details", () => {
            const h = initializer("entryPicker", failure);
            h.run();
            assert.doesNotMatch(JSON.stringify([...h.configuration, ...h.calls.logs]), /private-native-exception/);
        });
    });
}
{
    const failure = "url";
    describe(`assetDialog.init failure`, () => {
        test("returns fixed retry guidance instead of the native exception", () => {
            const h = initializer("assetDialog", failure);
            h.run();
            assert.equal(
                h.configuration.get("error"),
                "The Contentful picker could not be initialized. Reload Page Designer.",
            );
        });
        test("records only selected safe error metadata", () => {
            const h = initializer("assetDialog", failure);
            h.run();
            assert.deepEqual(plain(h.calls.logs), [["error", "picker.init_failed", { errorType: "Error" }]]);
        });
        test("never serializes native exception details", () => {
            const h = initializer("assetDialog", failure);
            h.run();
            assert.doesNotMatch(JSON.stringify([...h.configuration, ...h.calls.logs]), /private-native-exception/);
        });
    });
}
{
    const failure = "url";
    describe(`videoDialog.init failure`, () => {
        test("returns fixed retry guidance instead of the native exception", () => {
            const h = initializer("videoDialog", failure);
            h.run();
            assert.equal(
                h.configuration.get("error"),
                "The Contentful picker could not be initialized. Reload Page Designer.",
            );
        });
        test("records only selected safe error metadata", () => {
            const h = initializer("videoDialog", failure);
            h.run();
            assert.deepEqual(plain(h.calls.logs), [["error", "picker.init_failed", { errorType: "Error" }]]);
        });
        test("never serializes native exception details", () => {
            const h = initializer("videoDialog", failure);
            h.run();
            assert.doesNotMatch(JSON.stringify([...h.configuration, ...h.calls.logs]), /private-native-exception/);
        });
    });
}
{
    const failure = "dependency";
    describe(`assetPicker.init failure`, () => {
        test("returns fixed retry guidance instead of the native exception", () => {
            const h = initializer("assetPicker", failure);
            h.run();
            assert.equal(
                h.configuration.get("error"),
                "The Contentful picker could not be initialized. Reload Page Designer.",
            );
        });
        test("records only selected safe error metadata", () => {
            const h = initializer("assetPicker", failure);
            h.run();
            assert.deepEqual(plain(h.calls.logs), [["error", "picker.init_failed", { errorType: "Error" }]]);
        });
        test("never serializes native exception details", () => {
            const h = initializer("assetPicker", failure);
            h.run();
            assert.doesNotMatch(JSON.stringify([...h.configuration, ...h.calls.logs]), /private-native-exception/);
        });
    });
}
{
    const failure = "dependency";
    describe(`videoPicker.init failure`, () => {
        test("returns fixed retry guidance instead of the native exception", () => {
            const h = initializer("videoPicker", failure);
            h.run();
            assert.equal(
                h.configuration.get("error"),
                "The Contentful picker could not be initialized. Reload Page Designer.",
            );
        });
        test("records only selected safe error metadata", () => {
            const h = initializer("videoPicker", failure);
            h.run();
            assert.deepEqual(plain(h.calls.logs), [["error", "picker.init_failed", { errorType: "Error" }]]);
        });
        test("never serializes native exception details", () => {
            const h = initializer("videoPicker", failure);
            h.run();
            assert.doesNotMatch(JSON.stringify([...h.configuration, ...h.calls.logs]), /private-native-exception/);
        });
    });
}
