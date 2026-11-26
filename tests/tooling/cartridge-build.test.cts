import { testRoot, fixtureRequire } from "../helpers/environment.cjs";
import { test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import vm = require("node:vm");
const { packageRoot, cartridgesRoot } = fixtureRequire("./helpers/package.cjs");
const sourceRoot = path.resolve(testRoot, "../src/package/cartridges");
function filesUnder(directory: string): string[] {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(directory, entry.name);
        return entry.isDirectory() ? filesUnder(file) : [file];
    });
}
const sources = filesUnder(sourceRoot);
const scripts = compilerOutput().parsed.fileNames.filter((file: string) => !file.endsWith(".d.ts"));
test("CAP contains exactly the supported shared cartridges", () => {
    const cartridges = fs
        .readdirSync(cartridgesRoot, { withFileTypes: true })
        .filter((group) => group.isDirectory())
        .flatMap((group) =>
            fs
                .readdirSync(path.join(cartridgesRoot, group.name), { withFileTypes: true })
                .filter((entry) => entry.isDirectory())
                .map((entry) => `${group.name}/${entry.name}`),
        )
        .sort();
    assert.deepEqual(cartridges, ["bm_cartridges/bm_contentful", "site_cartridges/int_contentful"]);
});
test("CAP declares Storefront Next support", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(packageRoot, "commerce-app.json"), "utf8"));
    assert.deepEqual(Object.keys(manifest.storefrontSupport), ["sfnext"]);
});
test("server compiler inventory contains TypeScript authoring scripts", () => assert.ok(scripts.length > 0));
test("CAP source inventory contains ISML templates", () => assert.ok(sources.some((file) => file.endsWith(".isml"))));
for (const file of sources.filter((file) => file.endsWith(".ts"))) {
    const relative = path.relative(sourceRoot, file);
    test(`CAP excludes TypeScript source or declaration ${relative}`, () => {
        assert.equal(fs.existsSync(path.join(cartridgesRoot, relative)), false);
    });
}
for (const file of scripts) {
    const relative = path.relative(sourceRoot, file);
    const emitted = path.join(cartridgesRoot, relative.replace(/\.ts$/, ".js"));
    test(`CAP emits JavaScript for ${relative}`, () => assert.ok(fs.existsSync(emitted)));
    test(`CAP emits nonempty JavaScript for ${relative}`, () => assert.ok(fs.statSync(emitted).size > 0));
}
for (const file of sources.filter((file) => !file.endsWith(".ts"))) {
    const relative = path.relative(sourceRoot, file);
    test(`CAP preserves asset bytes for ${relative}`, () => {
        assert.deepEqual(fs.readFileSync(path.join(cartridgesRoot, relative)), fs.readFileSync(file));
    });
}
test("CAP excludes all TypeScript source and declarations", () => {
    assert.equal(
        filesUnder(cartridgesRoot).some((file) => file.endsWith(".ts")),
        false,
    );
});
test("CAP excludes compiler configuration", () => {
    assert.equal(
        filesUnder(cartridgesRoot).some((file) => /^tsconfig(?:\..+)?\.json$/.test(path.basename(file))),
        false,
    );
});
function compilerOutput() {
    const ts = fixtureRequire("typescript");
    const root = path.resolve(testRoot, "..");
    const configFile = path.join(root, "tsconfig.json");
    const config = ts.readConfigFile(configFile, ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root, {}, configFile);
    const emitted = new Set(
        parsed.fileNames
            .filter((file: string) => !file.endsWith(".d.ts"))
            .flatMap((file: string) => ts.getOutputFileNames(parsed, file, !ts.sys.useCaseSensitiveFileNames))
            .map((file: string) => path.resolve(file)),
    );
    return { config, parsed, emitted };
}
test("compiler configuration reads without errors", () => assert.equal(compilerOutput().config.error, undefined));
test("compiler configuration parses without errors", () => assert.deepEqual(compilerOutput().parsed.errors, []));
test("compiler output inventory is nonempty", () => assert.ok(compilerOutput().emitted.size > 0));
const root = path.resolve(testRoot, "..");
const copying = [
    ...filesUnder(path.join(root, "src/package"))
        .filter((file) => !file.endsWith(".ts"))
        .map((file) => ({ file, directory: path.join(root, "src/package") })),
    ...filesUnder(path.join(root, "package")).map((file) => ({ file, directory: path.join(root, "package") })),
];
for (const { file, directory } of copying) {
    test(`asset copying cannot overwrite compiler output for ${path.relative(root, file)}`, () => {
        assert.equal(compilerOutput().emitted.has(path.join(packageRoot, path.relative(directory, file))), false);
    });
}
const directory = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge/scripts/contentful");
const actions = fs.readdirSync(directory).filter((name) => name.endsWith(".js"));
test("CAP contains emitted native Script pipelets", () => assert.ok(actions.length > 0));
for (const action of actions) {
    test(`${action} loads with global execute without CommonJS bindings`, () => {
        const filename = path.join(directory, action);
        const context = {
            request: {},
            response: {},
            session: {},
            require: () => ({}),
            PIPELET_NEXT: 0,
            PIPELET_ERROR: 1,
        };
        vm.runInNewContext(fs.readFileSync(filename, "utf8"), context, { filename });
        assert.equal(typeof (context as typeof context & { execute?: unknown }).execute, "function");
    });
}
