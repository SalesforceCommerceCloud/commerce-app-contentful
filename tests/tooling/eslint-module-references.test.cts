import { testRoot, fixtureRequire } from "../helpers/environment.cjs";
import { test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import os = require("node:os");
import path = require("node:path");
import { ESLint } from "eslint";
const tseslint = fixtureRequire("typescript-eslint");
const local = fixtureRequire("../tools/eslint/index.cjs");

function environment(t: test.TestContext, tree: string, extension: string) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-module-rule-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const base = path.join(root, tree, "cartridges");
    const scripts = path.join(base, "bm/test_bm/cartridge/scripts");
    const other = path.join(base, "site/test_site/cartridge/scripts");
    fs.mkdirSync(path.join(scripts, "nested"), { recursive: true });
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(scripts, `nested/index.${extension}`), "module.exports = {};");
    fs.writeFileSync(path.join(other, `target.${extension}`), "module.exports = {};");
    fs.writeFileSync(path.join(scripts, "types.d.ts"), "export declare const value: string;");
    const eslint = new ESLint({
        cwd: root,
        overrideConfigFile: true,
        overrideConfig: [
            {
                files: ["**/*.{ts,js}"],
                languageOptions: { parser: tseslint.parser },
                plugins: { local },
                rules: {
                    "local/module-exists": [
                        "error",
                        { cartridgesDir: base, cartridgePath: ["bm/test_bm", "site/test_site"] },
                    ],
                },
            },
        ],
    });
    const filePath = path.join(scripts, `caller.${extension}`);
    return { other, lint: async (code: string) => (await eslint.lintText(code, { filePath }))[0].messages };
}
for (const [tree, extension] of [
    ["src", "ts"],
    ["dist", "js"],
] as const) {
    for (const id of [
        "./nested",
        "~/cartridge/scripts/nested",
        "*/cartridge/scripts/target",
        "test_site/cartridge/scripts/target",
        "dw/system/Site",
    ]) {
        test(`${tree} module checks resolve ${id}`, async (t) =>
            assert.deepEqual(await environment(t, tree, extension).lint(`require('${id}');`), []));
    }
    for (const id of [
        "./missing",
        "~/cartridge/scripts/missing",
        "*/cartridge/scripts/missing",
        "test_site/cartridge/scripts/missing",
        "unknown/cartridge/scripts/target",
        "./types",
    ]) {
        test(`${tree} module checks reject ${id}`, async (t) =>
            assert.equal(
                (await environment(t, tree, extension).lint(`require('${id}');`))[0]?.ruleId,
                "local/module-exists",
            ));
    }
    test(`${tree} module checks leave dynamic paths outside static validation`, async (t) =>
        assert.deepEqual(await environment(t, tree, extension).lint("require(moduleName);"), []));
    test(`${tree} module checks reject a deleted target`, async (t) => {
        const h = environment(t, tree, extension);
        fs.rmSync(path.join(h.other, `target.${extension}`));
        assert.equal(
            (await h.lint("require('test_site/cartridge/scripts/target');"))[0]?.ruleId,
            "local/module-exists",
        );
    });
}
test("source TS cannot satisfy a missing emitted JS module", async (t) => {
    const h = environment(t, "dist", "js");
    fs.rmSync(path.join(h.other, "target.js"));
    fs.writeFileSync(path.join(h.other, "target.ts"), "export = {};");
    assert.equal((await h.lint("require('test_site/cartridge/scripts/target');"))[0]?.ruleId, "local/module-exists");
});
for (const { tree, extension, options } of [
    { tree: "src", extension: "ts", options: {} },
    {
        tree: "dist",
        extension: "js",
        options: { overrideConfigFile: path.resolve(testRoot, "../tools/eslint/artifacts.config.mjs") },
    },
]) {
    test(`${tree} ESLint configuration enables the module guard`, async () => {
        const eslint = new ESLint({ cwd: path.resolve(testRoot, ".."), ...options });
        const filePath = `${tree}/package/cartridges/bm_cartridges/bm_contentful/cartridge/scripts/module-fixture.${extension}`;
        const [result] = await eslint.lintText("require('bm_contentful/cartridge/scripts/nonexistent');", { filePath });
        assert.ok(result.messages.some((message) => message.ruleId === "local/module-exists"));
    });
}
