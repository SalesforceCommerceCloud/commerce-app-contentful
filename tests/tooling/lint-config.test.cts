import { testRoot } from "../helpers/environment.cjs";

import assert = require("node:assert/strict");
import { test } from "node:test";
import fs = require("node:fs");
import path = require("node:path");
import { ESLint, type Linter } from "eslint";
import ts = require("typescript");

const eslint = new ESLint();
const server = "src/package/cartridges/site_cartridges/int_contentful/cartridge/scripts/lint-fixture.ts";
const editorInit =
    "src/package/cartridges/bm_cartridges/bm_contentful/cartridge/experience/editors/contentful/lint-fixture.ts";
const browser =
    "src/package/cartridges/bm_cartridges/bm_contentful/cartridge/static/default/experience/editors/contentful/lint-fixture.js";

const browserModule = browser.replace(/\.js$/, ".ts");

async function lint(code: string, filePath: string) {
    const [result] = await eslint.lintText(code, { filePath });
    return result.messages;
}

for (const [name, filePath] of [
    ["site service", server],
    ["BM editor initializer", editorInit],
]) {
    for (const { syntax, code } of [
        { syntax: "optional chaining", code: "module.exports = (value) => value?.name;" },
        { syntax: "nullish coalescing", code: 'module.exports = (value) => value ?? "default";' },
    ]) {
        test(`${name} permits compiler-lowered ${syntax}`, async () => {
            assert.deepEqual(await lint(code, filePath), []);
        });
    }
    test(`${name} still rejects unsupported Object.hasOwn`, async () => {
        const messages = await lint('module.exports = (value) => Object.hasOwn(value, "name");', filePath);
        assert.ok(messages.some((message) => message.ruleId === "es-x/no-object-hasown"));
    });
}

test("B2C Commerce lint permits supported 22.7 features and CommonJS", async () => {
    const code =
        'const settings = { name: "entry" }; module.exports = () => Object.entries(settings).map(([key, value]) => `${key}:${value}`).includes("name:entry");';
    assert.deepEqual(await lint(code, server), []);
});

const adapterRoot = "src/package/cartridges/bm_cartridges/bm_contentful/cartridge/scripts/contentful";
const adapters = fs.readdirSync(adapterRoot).filter((file) => file.endsWith(".ts") || file.endsWith(".js"));
test("native Script adapter inventory is nonempty", () => assert.ok(adapters.length > 0));
for (const file of adapters) {
    const filePath = `${adapterRoot}/${file}`;
    test(`${file} permits native global execute`, async () =>
        assert.deepEqual(
            await lint(
                "/* exported execute */\nfunction execute(pdict) { pdict.value = request.httpMethod; return PIPELET_NEXT; }",
                filePath,
            ),
            [],
        ));
    test(`${file} permits compiler-lowered operators`, async () => {
        assert.deepEqual(
            await lint(
                '/* exported execute */\nfunction execute(pdict) { pdict.value = request?.httpMethod ?? "GET"; return PIPELET_NEXT; }',
                filePath,
            ),
            [],
        );
    });
    test(`${file} retains Rhino runtime API restrictions`, async () => {
        const messages = await lint(
            '/* exported execute */\nfunction execute(pdict) { pdict.value = Object.hasOwn(pdict, "value"); return PIPELET_NEXT; }',
            filePath,
        );
        assert.ok(messages.some((message) => message.ruleId === "es-x/no-object-hasown"));
    });
}

test("B2C Commerce lint catches Rhino loop const while modern browser bindings remain valid", async () => {
    const messages = await lint(
        "module.exports = () => { for (let i = 0; i < 2; i++) { const value = i; dw.system.Logger.info(value); } };",
        server,
    );
    assert.ok(messages.some((message) => message.ruleId === "sfcc/rhino-const-compat"));
    assert.deepEqual(await lint("for (let i = 0; i < 2; i++) { const value = i; console.info(value); }", browser), []);
});

test("browser lint permits modern syntax and editor globals without server restrictions", async () => {
    assert.deepEqual(
        await lint(
            'subscribe("sfcc:value", (value) => emit({ type: "sfcc:value", payload: value?.entryId ?? null }));',
            browser,
        ),
        [],
    );
});

test("lint prefers includes for membership while retaining index lookup", async () => {
    const messages = await lint('module.exports = (items) => items.indexOf("entry") !== -1;', server);
    assert.ok(messages.some((message) => message.ruleId === "unicorn/prefer-includes"));
    assert.deepEqual(await lint('module.exports = (items) => items.indexOf("entry");', server), []);
});

test("Node and SFNext files use their own runtime and language profiles", async () => {
    assert.deepEqual(
        await lint('module.exports = () => process.env.NAME ?? "default";', "scripts/lint-fixture.cjs"),
        [],
    );
    assert.deepEqual(
        await lint(
            'module.exports = () => process.env.NAME ?? "default";',
            "package/storefront-next/.claude/skills/generate-contentful-mappings/scripts/lint-fixture.cjs",
        ),
        [],
    );
    assert.deepEqual(
        await lint(
            'export const entryName = (value: { name?: string }): string => value?.name ?? "default";',
            "package/storefront-next/src/lint-fixture.ts",
        ),
        [],
    );
    const messages = await lint(
        'import { useState } from "react"; export function Component() { if (true) useState(0); return null; }',
        "package/storefront-next/src/lint-fixture.tsx",
    );
    assert.ok(messages.some((message) => message.ruleId === "react-hooks/rules-of-hooks"));
});

const runtimeProfiles = [
    server,
    editorInit,
    browser,
    browserModule,
    "scripts/lint-fixture.cjs",
    "package/storefront-next/src/lint-fixture.ts",
];
for (const filePath of runtimeProfiles) {
    test(`${filePath} rejects nested ternaries`, async () => {
        const messages = await lint('const pick = (a, b) => a ? "a" : b ? "b" : "c"; console.info(pick);', filePath);
        assert.ok(messages.some((message) => message.ruleId === "no-nested-ternary"));
    });
    test(`${filePath} permits one conditional expression`, async () => {
        const messages = await lint('const pick = (a) => a ? "a" : "b"; console.info(pick);', filePath);
        assert.equal(
            messages.some((message) => message.ruleId === "no-nested-ternary"),
            false,
        );
    });
    test(`${filePath} identifies literal constants`, async () => {
        const messages = await lint("function delay() { const timeout = 5000; return timeout; } delay();", filePath);
        assert.ok(messages.some((message) => message.ruleId === "local/prefer-module-constants"));
    });
    test(`${filePath} does not capture dynamic request state`, async () => {
        const messages = await lint(
            'function label(input) { const text = input.name; return text; } label({name: "entry"});',
            filePath,
        );
        assert.equal(
            messages.some((message) => message.ruleId === "local/prefer-module-constants"),
            false,
        );
    });
}
test("test fixtures are exempt from production constant hoisting", async () => {
    const messages = await lint(
        "function delay() { const timeout = 5000; return timeout; } delay();",
        "tests/lint-fixture.cjs",
    );
    assert.equal(
        messages.some((message) => message.ruleId === "local/prefer-module-constants"),
        false,
    );
});

const bmRoot = path.resolve(testRoot, "../src/package/cartridges/bm_cartridges/bm_contentful");
const bmFiles = fs
    .readdirSync(bmRoot, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") || file.endsWith(".js"));
test("BM lint inventory is nonempty", () => assert.ok(bmFiles.length > 0));
test("repository lint discovers every BM runtime file", async () => {
    const discovered = new Set((await eslint.lintFiles(["."])).map((result) => result.filePath));
    assert.deepEqual(
        bmFiles.filter((file) => !discovered.has(path.join(bmRoot, file))),
        [],
    );
});
const browserFiles = bmFiles.filter((file) => file.split(path.sep).includes("static"));
const browserScriptFiles = browserFiles.filter((file) => file.endsWith(".js"));
const browserModuleFiles = browserFiles.filter((file) => file.endsWith(".ts"));
const serverFiles = bmFiles.filter((file) => !file.split(path.sep).includes("static"));
const pipeletFiles = serverFiles.filter((file) => file.includes(`${path.sep}scripts${path.sep}contentful${path.sep}`));
const moduleFiles = serverFiles.filter((file) => !file.includes(`${path.sep}scripts${path.sep}contentful${path.sep}`));
const baseRules = { curly: 2, "no-nested-ternary": 2, "local/prefer-module-constants": 2 };
const serverRules = {
    ...baseRules,
    "local/module-exists": 2,
    "no-undef": 0,
    "@typescript-eslint/no-unused-vars": 2,
    "sfcc/rhino-const-compat": 2,
    "es-x/no-optional-chaining": 0,
    "es-x/no-nullish-coalescing-operators": 0,
};
const browserRules = {
    ...baseRules,
    "local/module-exists": 0,
    "no-var": 2,
    "prefer-const": 2,
    "es-x/no-optional-chaining": 0,
};
for (const { files, rules } of [
    { files: browserScriptFiles, rules: { ...browserRules, "no-undef": 2 } },
    { files: browserModuleFiles, rules: { ...browserRules, "no-undef": 0, "@typescript-eslint/no-unused-vars": 2 } },
    { files: pipeletFiles, rules: { ...serverRules, "no-var": 0, "sfcc/prefer-const": 0 } },
    { files: moduleFiles, rules: { ...serverRules, "no-var": 2, "sfcc/prefer-const": 2 } },
]) {
    for (const file of files) {
        for (const [rule, expected] of Object.entries(rules)) {
            test(`${file} configures ${rule} severity ${expected}`, async () => {
                const config = (await eslint.calculateConfigForFile(path.join(bmRoot, file)))!;
                assert.equal(config.rules![rule]?.[0] ?? 0, expected);
            });
        }
    }
}
for (const file of browserFiles) {
    test(`${file} has the browser document global`, async () =>
        assert.equal(
            ((await eslint.calculateConfigForFile(path.join(bmRoot, file)))!.languageOptions as Linter.LanguageOptions)
                .globals!.document,
            false,
        ));
}
const disabledGlobalAccess: ReadonlyArray<Linter.GlobalConf | undefined> = [undefined, "off"];
for (const file of serverFiles) {
    test(`${file} excludes the browser document global`, async () =>
        assert.ok(
            disabledGlobalAccess.includes(
                (
                    (await eslint.calculateConfigForFile(path.join(bmRoot, file)))!
                        .languageOptions as Linter.LanguageOptions
                ).globals!.document,
            ),
        ));
}
for (const file of [...browserScriptFiles, ...pipeletFiles]) {
    test(`${file} uses script mode`, async () =>
        assert.equal(
            (await eslint.calculateConfigForFile(path.join(bmRoot, file)))!.languageOptions.sourceType,
            "script",
        ));
}
for (const file of browserModuleFiles) {
    test(`${file} uses module mode`, async () =>
        assert.equal(
            (await eslint.calculateConfigForFile(path.join(bmRoot, file)))!.languageOptions.sourceType,
            "module",
        ));
}
for (const [filePath, expected] of [
    ["dist/package/cartridges/bm_cartridges/bm_contentful/cartridge/scripts/module-fixture.js", 2],
    ["dist/package/cartridges/bm_cartridges/bm_contentful/cartridge/static/default/module-fixture.js", 0],
] as const) {
    test(`${filePath} artifact module guard severity is ${expected}`, async () => {
        const artifacts = new ESLint({
            overrideConfigFile: path.resolve(testRoot, "../tools/eslint/artifacts.config.mjs"),
        });
        assert.equal(
            (await artifacts.calculateConfigForFile(filePath))?.rules?.["local/module-exists"]?.[0] ?? 0,
            expected,
        );
    });
}
for (const [filePath, expected] of [
    [server, 2],
    [editorInit, 2],
    [browser, 0],
    ["scripts/lint-fixture.cjs", 0],
    ["package/storefront-next/src/lint-fixture.ts", 0],
] as const) {
    test(`${filePath} scopes the cartridge module guard`, async () =>
        assert.equal(
            (await eslint.calculateConfigForFile(filePath))!.rules!["local/module-exists"]?.[0] ?? 0,
            expected,
        ));
    test(`${filePath} requires braces for both conditional arms`, async () => {
        const messages = await lint(
            "function pick(value) { if (value) return 1; else return 0; } pick(true);",
            filePath,
        );
        assert.equal(messages.filter((message) => message.ruleId === "curly").length, 2);
    });
    test(`${filePath} requires loop braces`, async () => {
        const messages = await lint("for (let i = 0; i < 2; i++) console.info(i);", filePath);
        assert.ok(messages.some((message) => message.ruleId === "curly"));
    });
    test(`${filePath} accepts fully braced conditional arms`, async () => {
        const messages = await lint(
            "function pick(value) { if (value) { return 1; } else if (value === false) { return 0; } else { return -1; } } pick(true);",
            filePath,
        );
        assert.equal(
            messages.some((message) => message.ruleId === "curly"),
            false,
        );
    });
}
for (const extension of ["js", "cjs", "mjs", "ds"]) {
    for (const filePath of [server, editorInit]) {
        test(`${filePath} rejects server .${extension} bypass`, async () => {
            const messages = await lint(
                'module.exports = function () { return fetch("https://example.test/"); };',
                filePath.replace(/\.ts$/, `.${extension}`),
            );
            assert.ok(
                messages.some(
                    (message) => message.ruleId === "no-restricted-syntax" && /TypeScript/.test(message.message),
                ),
            );
        });
    }
}
test("browser fetch remains permitted", async () =>
    assert.deepEqual(await lint('fetch("https://example.test/");', browser), []));

test("site cartridge rejects a missing executable module", async () => {
    const missing = await lint('module.exports = require("./missing-module");', server);
    assert.ok(missing.some((message) => message.ruleId === "local/module-exists"));
});

test("bundled editor lint permits Lit modules and browser host globals", async () => {
    assert.deepEqual(
        await lint(
            'import { html } from "lit"; export const label = (value: string): unknown => html`<p>${value}</p>`; subscribe("sfcc:disabled", (disabled: boolean) => emit({type: "sfcc:valid", payload: !disabled}));',
            browserModule,
        ),
        [],
    );
});

const artifactFile = "dist/package/cartridges/site_cartridges/int_contentful/cartridge/scripts/operator-fixture.js";
const operatorArtifacts = new ESLint({
    overrideConfigFile: path.resolve(testRoot, "../tools/eslint/artifacts.config.mjs"),
});
for (const { syntax, source } of [
    { syntax: "optional chaining", source: "module.exports = function (value) { return value?.name; };" },
    { syntax: "nullish coalescing", source: 'module.exports = function (value) { return value ?? "default"; };' },
]) {
    test(`artifact lint rejects uncompiled ${syntax}`, async () => {
        const [result] = await operatorArtifacts.lintText(source, { filePath: artifactFile });
        assert.equal(result.fatalErrorCount, 1);
    });
    test(`artifact lint accepts ${syntax} lowered using the server compiler configuration`, async () => {
        const configPath = path.resolve(testRoot, "../tsconfig.json");
        const config = ts.readConfigFile(configPath, ts.sys.readFile);
        const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, path.dirname(configPath));
        const emitted = ts.transpileModule(source, { compilerOptions: parsed.options, fileName: server });
        const [result] = await operatorArtifacts.lintText(emitted.outputText, { filePath: artifactFile });
        assert.deepEqual(result.messages, []);
    });
}
