"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "../..");
function cli(file, args = []) {
    return spawnSync(process.execPath, [path.join(root, file), ...args], {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, CONTENTFUL_CMA_TOKEN: "" },
    });
}
function directory(t) {
    const result = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-cli-"));
    t.after(() => fs.rmSync(result, { recursive: true, force: true }));
    return result;
}

for (const flag of ["--help", "-h"]) {
    test(`storefront installer reports help for ${flag}`, () => {
        const result = cli("scripts/copy-to-storefront.cjs", [flag]);
        assert.equal(result.status, 0);
        assert.match(result.stdout, /Usage: npm run install:storefront/);
    });
}
for (const [name, args] of [
    ["missing", []],
    ["extra", ["one", "two"]],
]) {
    test(`storefront installer rejects ${name} arguments`, () =>
        assert.equal(cli("scripts/copy-to-storefront.cjs", args).status, 1));
}
test("storefront installer rejects a file destination", (t) => {
    const file = path.join(directory(t), "file");
    fs.writeFileSync(file, "");
    const result = cli("scripts/copy-to-storefront.cjs", [file]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /existing SFNext repository directory/);
});
test("storefront installer rejects a missing destination", (t) =>
    assert.equal(cli("scripts/copy-to-storefront.cjs", [path.join(directory(t), "missing")]).status, 1));
for (const name of ["about-us", "home"]) {
    const file = `scripts/seed-contentful-${name}.cjs`;
    test(`${name} seed command exposes help`, () => {
        const result = cli(file, ["--help"]);
        assert.equal(result.status, 0);
        assert.match(result.stdout, new RegExp(`install:demo:${name}`));
    });
    test(`${name} seed command rejects incomplete noninteractive input`, () => {
        const result = cli(file);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /Specify --storefront/);
    });
    test(`${name} seed command rejects invalid setup without network access`, () => {
        const result = cli(file, ["--storefront", "/not-used", "--locale", "en-US"]);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /Demo setup failed/);
    });
}

test("ISML contract CLI checks default inputs, explicit files, empty and missing inputs", (t) => {
    const script = "tools/validation/validate-isml.cjs";
    assert.equal(cli(script).status, 0);
    const dir = directory(t);
    const valid = path.join(dir, "valid.isml");
    fs.writeFileSync(valid, '<isprint value="${value}"/>');
    assert.equal(cli(script, ["--unused-flag", valid]).status, 0);
    const ignored = path.join(dir, "not-template.txt");
    fs.writeFileSync(ignored, "");
    const empty = cli(script, [ignored]);
    assert.equal(empty.status, 1);
    assert.match(empty.stderr, /No ISML templates/);
    const missing = cli(script, [path.join(dir, "missing")]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /missing ISML input/);
    fs.writeFileSync(valid, '<a href="${base}/sprite.svg#${icon}">Bad</a>');
    assert.match(cli(script, [valid]).stderr, /complete fragment URL/);
});

test("cartridge CLI defaults to assembled output and reports validation or IO failures", (t) => {
    const script = "tools/validation/validate-cartridges.cjs";
    const valid = cli(script);
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(valid.stdout, /registrations are valid/);
    const dir = directory(t);
    const base = path.join(dir, "package/cartridges/site_cartridges/test");
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(base, "package.json"), '{"name":"test"}');
    fs.writeFileSync(path.join(base, "unknown.xml"), "<unknown/>");
    const invalid = cli(script, [dir]);
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /unrecognized XML document/);
    const missing = cli(script, [path.join(dir, "missing")]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /ENOENT/);
});
