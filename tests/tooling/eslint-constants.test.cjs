"use strict";

const { RuleTester } = require("eslint");
const { rules } = require("../../tools/eslint/index.cjs");

const tester = new RuleTester();
tester.run("prefer-module-constants", rules["prefer-module-constants"], {
    valid: [
        'function load() { const unused = "entry"; }',
        'function load() { const value = "entry"; value = "asset"; return value; }',
        'function load() { const items = ["entry"]; return items.includes; }',
        "function load(value) { const kind = typeof value; return kind; }",
        'function load(value) { const names = ["entry"]; return names[value](); }',
        'const LABEL = "entry"; export function label() { return LABEL; }',
        '(() => { const LABEL = "entry"; console.info(LABEL); })();',
        "function load(request) { const locale = request.locale; return locale; }",
        'function load() { const label = translate("entry"); return label; }',
        'function load() { const result = { name: "entry" }; return result; }',
        "function load() { const pattern = /entry/; return pattern; }",
        'function load() { const items = []; items.push("entry"); return items; }',
        'function load() { const value = ""; return value; }',
        "function load() { const value = 0; return value; }",
        "function load() { const value = false; return value; }",
        'function load() { let value = "entry"; value = "asset"; return value; }',
        'function load() { const items = ["entry"]; items.push("asset"); return items.length; }',
        'function load() { const items = ["entry"]; items[0] = "asset"; return items.length; }',
        'function load() { const items = ["entry"]; items.length = 0; }',
        'function load() { const items = ["entry"]; items.length++; }',
        'function load() { const items = ["entry"]; delete items.length; }',
        'function load(input) { const items = ["entry"]; ({length: items.length} = input); }',
        'function load() { const items = ["entry"]; return items; }',
        'function load(consume) { const items = ["entry"]; consume(items); }',
        'function load() { const items = ["entry"]; items.forEach((value, index, array) => array.push(value)); }',
        'function load() { const items = ["entry"]; items.forEach((...args) => args[2].push("asset")); }',
        'function load() { const items = ["entry"]; items.forEach(function () { arguments[2].push("asset"); }); }',
        'function load() { const items = [{ name: "entry" }]; return items.map((item) => item.name); }',
        "function load(name) { const items = [name]; return items.includes(name); }",
    ],
    invalid: [
        { code: "function load() { const timeout = -5000; return timeout; }", errors: [{ messageId: "extract" }] },
        { code: "function load() { const timeout = +5000; return timeout; }", errors: [{ messageId: "extract" }] },
        {
            code: 'function load() { const label = "entry"; return label; }',
            errors: [{ messageId: "extract", data: { name: "label" } }],
        },
        {
            code: "function load() { const timeout = 15 * 60 * 1000; return timeout; }",
            errors: [{ messageId: "extract" }],
        },
        { code: "function load() { const label = `entry`; return label; }", errors: [{ messageId: "extract" }] },
        {
            code: 'function load() { const names = ["Entry", "Asset"]; return names.includes("Entry"); }',
            errors: [{ messageId: "extract" }],
        },
        {
            code: 'function load() { const names = ["Entry", "Asset"]; return names.map((name) => name.toLowerCase()); }',
            errors: [{ messageId: "extract" }],
        },
        {
            code: 'function load(consume) { const names = ["Entry"]; names.forEach((name) => consume(name)); }',
            errors: [{ messageId: "extract" }],
        },
        {
            code: "(() => { function load() { const timeout = 5000; return timeout; } console.info(load()); })();",
            errors: [{ messageId: "extract" }],
        },
    ],
});
