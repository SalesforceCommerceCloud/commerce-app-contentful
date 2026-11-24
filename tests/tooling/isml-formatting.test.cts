import { testRoot, fixtureRequire } from "../helpers/environment.cjs";
import { test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import os = require("node:os");
import path = require("node:path");
const { validateTemplate, formatTemplate } = fixtureRequire("./helpers/validation.cjs");

function fixture(t: test.TestContext, source: string | NodeJS.ArrayBufferView<ArrayBufferLike>) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-isml-format-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const file = path.join(root, "fixture.isml");
    fs.writeFileSync(file, source);
    return file;
}

for (const [name, source] of [
    ["wrong indent", "<div>\n<p>Wrong indent</p>\n</div>"],
    ["compact markup", "<div><p>Compact</p></div>"],
    ["tabs", "<div>\n\t<p>Tab</p>\n</div>"],
    ["trailing spaces", "<p>Trailing</p>  "],
]) {
    test(`ISML checking rejects ${name}`, (t) => {
        assert.equal(validateTemplate(fixture(t, source), source).valid, false);
    });
    test(`ISML checking leaves ${name} input unchanged`, (t) => {
        const file = fixture(t, source);
        validateTemplate(file, source);
        assert.equal(fs.readFileSync(file, "utf8"), source);
    });
}

test("ISML formatting fixes indentation and compact markup and is idempotent", (t) => {
    const source =
        '<isif condition="${!empty(pdict.error)}"><div><isprint value="${pdict.error}" encoding="htmlcontent"/></div></isif>';
    const file = fixture(t, source);
    assert.equal(formatTemplate(file).valid, true);
    const formatted = fs.readFileSync(file, "utf8");
    assert.match(formatted, /\n {4}<div>\n {8}<isprint/);
    assert.equal(formatted.replace(/\s/g, ""), source.replace(/\s/g, ""));
    assert.equal(formatTemplate(file).valid, true);
    assert.equal(fs.readFileSync(file, "utf8"), formatted);
    // A later checking invocation must remain read-only after formatting.
    const broken = "<div>\n<p>Still wrong</p>\n</div>";
    fs.writeFileSync(file, broken);
    assert.equal(validateTemplate(file, broken).valid, false);
    assert.equal(fs.readFileSync(file, "utf8"), broken);
});

const templateDirectory = path.join(
    testRoot,
    "../src/package/cartridges/bm_cartridges/bm_contentful/cartridge/templates/default/contentful",
);
for (const name of fs.readdirSync(templateDirectory)) {
    test(`formatting ${name} preserves expressions and reaches a stable result`, (t) => {
        const source = fs.readFileSync(path.join(templateDirectory, name), "utf8");
        const file = fixture(t, source.replace(/^ +/gm, ""));
        assert.equal(formatTemplate(file).valid, true);
        const formatted = fs.readFileSync(file, "utf8");
        assert.equal(formatted.replace(/\s/g, ""), source.replace(/\s/g, ""));
        assert.deepEqual(formatted.match(/\$\{[^}]*\}/g), source.match(/\$\{[^}]*\}/g));
        assert.equal(formatTemplate(file).valid, true);
        assert.equal(fs.readFileSync(file, "utf8"), formatted);
    });
}
