import { testRoot, fixtureRequire } from "../helpers/environment.cjs";
import { test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import os = require("node:os");
import path = require("node:path");
const { validateCartridges } = fixtureRequire("./helpers/validation.cjs");

function fixture(t: test.TestContext) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-xml-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.cpSync(fixtureRequire("./helpers/package.cjs").cartridgesRoot, path.join(root, "package/cartridges"), {
        recursive: true,
    });
    return root;
}

test("validator rejects malformed XML, missing scripts/templates and pipeline branches", async (t) => {
    const root = fixture(t);
    const base = path.join(root, "package/cartridges/bm_cartridges/bm_contentful/cartridge");
    fs.rmSync(path.join(base, "scripts/contentful/StatusStart.js"));
    fs.rmSync(path.join(base, "templates/default/contentful/Status.isml"));
    const menu = path.join(base, "bm_extensions.xml");
    fs.writeFileSync(menu, fs.readFileSync(menu, "utf8").replace('node="Start"', 'node="Missing"'));
    fs.writeFileSync(path.join(base, "broken.xml"), "<one><two></one>");
    const errors = (await validateCartridges(root)).join("\n");
    assert.match(errors, /StatusStart.js/);
    assert.match(errors, /Status.isml/);
    assert.match(errors, /unknown pipeline branch Missing/);
    assert.match(errors, /broken.xml/);
});
test("validator rejects a public view endpoint ending without a response node", async (t) => {
    const root = fixture(t);
    const base = path.join(root, "package/cartridges/bm_cartridges/bm_contentful/cartridge/pipelines");
    const picker = path.join(base, "ContentfulPicker.xml");
    fs.writeFileSync(picker, fs.readFileSync(picker, "utf8").replace("<stop-node />", "<end-node />"));
    assert.match(
        (await validateCartridges(root)).join("\n"),
        /ContentfulPicker.xml: public view branch Search must finish with interaction-node or stop-node, not end-node/,
    );
});
test("private view helper branches may return to their pipeline caller with end-node", async (t) => {
    const root = fixture(t);
    const helper = path.join(
        root,
        "package/cartridges/bm_cartridges/bm_contentful/cartridge/pipelines/PrivateHelper.xml",
    );
    fs.writeFileSync(
        helper,
        `<pipeline type="view"><branch basename="Helper"><segment>
        <node><start-node call-mode="private" name="Helper" /></node><simple-transition />
        <node><end-node /></node></segment></branch></pipeline>`,
    );
    assert.deepEqual(await validateCartridges(root), []);
});
test("Klaus project validation rejects missing hook scripts", async (t) => {
    const root = fixture(t);
    const scripts = path.join(root, "package/cartridges/site_cartridges/int_contentful/cartridge/scripts");
    fs.rmSync(path.join(scripts, "hooks/checkConnectionHealth.js"));
    const errors = (await validateCartridges(root)).join("\n");
    assert.match(errors, /Script for hook.*checkConnectionHealth/);
});

test("B2C CLI schema validation rejects invalid BM XML and unknown documents", async (t) => {
    const root = fixture(t);
    const base = path.join(root, "package/cartridges/bm_cartridges/bm_contentful/cartridge");
    const menu = path.join(base, "bm_extensions.xml");
    fs.writeFileSync(menu, fs.readFileSync(menu, "utf8").replace('site="true"', 'site="invalid"'));
    fs.writeFileSync(path.join(base, "unknown.xml"), '<custom xmlns="urn:unknown" />');
    fs.writeFileSync(path.join(base, "malformed-pipeline.xml"), "<pipeline><branch></pipeline>");
    const errors = (await validateCartridges(root)).join("\n");
    assert.match(errors, /bm_extensions.xml: line \d+:.*invalid/);
    assert.match(errors, /unknown.xml: unrecognized XML document/);
    assert.match(errors, /malformed-pipeline.xml: line \d+:/);
});

test("B2C CLI validates packaged IMPEX", async (t) => {
    const root = fixture(t);
    fs.cpSync(
        path.join(fixtureRequire("./helpers/package.cjs").packageRoot, "impex"),
        path.join(root, "package/impex"),
        {
            recursive: true,
        },
    );
    assert.deepEqual(await validateCartridges(root), []);
});

test("ISML validation rejects broken structure and conflict markers", (t) => {
    const { validateTemplate } = fixtureRequire("./helpers/validation.cjs");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-isml-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const file = path.join(root, "fixture.isml");
    function valid(source: string | NodeJS.ArrayBufferView<ArrayBufferLike>) {
        fs.writeFileSync(file, source);
        return validateTemplate(file, source).valid;
    }
    assert.equal(valid('<isif condition="${true}">\n    <p>Good</p>\n</isif>'), true);
    assert.equal(valid('<isif condition="${true}"><p>Broken</isif>'), false);
    assert.equal(valid("<p>\n<<<<<<< HEAD\n</p>"), false);
    assert.equal(
        valid(
            `<svg>\n    <use href="\${URLUtils.webRoot()}/slds/icons/utility-sprite/svg/symbols.svg#\${field.isSet ? 'key' : 'close'}"></use>\n</svg>`,
        ),
        false,
    );
    assert.equal(
        valid(
            `<svg>\n    <use href="\${URLUtils.webRoot() + '/slds/icons/utility-sprite/svg/symbols.svg#' + (field.isSet ? 'key' : 'close')}"></use>\n</svg>`,
        ),
        true,
    );
    assert.equal(valid('<a href="#details">Details</a>'), true);
});

function compilerFixture(t: test.TestContext) {
    const { spawnSync } = fixtureRequire("node:child_process");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-types-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.symlinkSync(path.resolve(testRoot, "../.b2c-script-types"), path.join(root, ".b2c-script-types"), "junction");
    const scripts = path.join(root, "src/package/cartridges/bm_cartridges/test_bm/cartridge/scripts");
    const siteScripts = path.join(root, "src/package/cartridges/site_cartridges/test_site/cartridge/scripts");
    fs.mkdirSync(scripts, { recursive: true });
    fs.mkdirSync(siteScripts, { recursive: true });
    fs.writeFileSync(
        path.join(siteScripts, "target.ts"),
        "export function double(value: number): number { return value * 2; }",
    );
    const caller = path.join(scripts, "caller.ts");
    const validSource = `import Site = require('dw/system/Site');
import target = require('test_site/cartridge/scripts/target');
import Status = require('dw/system/Status');
import type Health = require('dw/commerceapps/hooks/ConnectionHealthCheckHooks');
Site.getCurrent();
target.double(2);
export = { checkConnectionHealth: () => new Status(Status.OK) } satisfies Health;`;
    fs.writeFileSync(caller, validSource);
    const project = path.join(root, "tsconfig.json");
    fs.writeFileSync(
        project,
        JSON.stringify({
            extends: path.resolve(testRoot, "../tsconfig.json"),
            compilerOptions: { baseUrl: root, rootDir: "src", outDir: "output" },
            include: ["src/package/cartridges/**/*.ts", ".b2c-script-types/types/**/*.d.ts"],
        }),
    );
    function compile() {
        return spawnSync(
            process.execPath,
            [fixtureRequire.resolve("typescript/bin/tsc"), "--project", project, "--pretty", "false"],
            { cwd: root, encoding: "utf8" },
        );
    }
    return { root, caller, validSource, compile };
}
function invalidCompilation(t: test.TestContext) {
    const h = compilerFixture(t);
    h.compile();
    fs.rmSync(path.join(h.root, "output"), { recursive: true, force: true });
    fs.writeFileSync(
        h.caller,
        `${h.validSource}
Site.missingPlatformMethod();
target.double('wrong');
process.exit(1);
document.title = 'unsupported';
import missing = require('test_site/cartridge/scripts/missing');
const wrongExport = { wrongName: () => new Status(Status.OK) } satisfies Health;
const wrongReturn = { checkConnectionHealth: () => 'wrong' } satisfies Health;`,
    );
    return { ...h, result: h.compile() };
}
test("normal tsc compiles valid cartridge API/hook types", (t) => {
    const h = compilerFixture(t);
    const result = h.compile();
    assert.equal(result.status, 0, result.stdout + result.stderr);
});
test("normal tsc emits valid cartridge JavaScript", (t) => {
    const h = compilerFixture(t);
    h.compile();
    assert.ok(
        fs.existsSync(path.join(h.root, "output/package/cartridges/bm_cartridges/test_bm/cartridge/scripts/caller.js")),
    );
});
test("normal tsc rejects invalid cartridge API/hook types", (t) =>
    assert.equal(invalidCompilation(t).result.status, 1));
for (const code of [2339, 2345, 2307, 2353, 2322]) {
    test(`normal tsc reports cartridge diagnostic TS${code}`, (t) => {
        const { result } = invalidCompilation(t);
        assert.match(result.stdout + result.stderr, new RegExp(`TS${code}:`));
    });
}
for (const name of ["process", "document"]) {
    test(`normal tsc rejects unsupported ${name} global`, (t) => {
        const { result } = invalidCompilation(t);
        assert.match(result.stdout + result.stderr, new RegExp(`Cannot find name '${name}'`));
    });
}
test("normal tsc noEmitOnError prevents invalid output", (t) =>
    assert.equal(fs.existsSync(path.join(invalidCompilation(t).root, "output")), false));

test("ISML contract checks reject missing and empty inputs", (t) => {
    const { validateIsmlContracts } = fixtureRequire("../tools/validation/validate-isml.cjs");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-empty-isml-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    assert.match(validateIsmlContracts([root]).join("\n"), /No ISML templates/);
    assert.match(validateIsmlContracts([path.join(root, "missing.isml")]).join("\n"), /missing ISML input/);
});

test("pipeline references without branch definitions are reported rather than skipped", async (t) => {
    const root = fixture(t);
    const base = path.join(root, "package/cartridges/bm_cartridges/bm_contentful/cartridge");
    fs.writeFileSync(path.join(base, "pipelines/ViewContentfulStatus.xml"), '<pipeline type="view"/>');
    assert.match((await validateCartridges(root)).join("\n"), /unknown pipeline branch Start/);
});
