const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "../../package/storefront-next/src/extensions/contentful");
function load(file, jsonOverride) {
    const module = { exports: {} };
    const source = fs.readFileSync(file, "utf8");
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    }).outputText;
    vm.runInNewContext(
        code,
        {
            module,
            exports: module.exports,
            require(id) {
                if (id.endsWith(".json")) {
                    return jsonOverride === undefined
                        ? JSON.parse(fs.readFileSync(path.resolve(path.dirname(file), id), "utf8"))
                        : jsonOverride;
                }
                return load(path.resolve(path.dirname(file), `${id}.ts`), jsonOverride);
            },
        },
        { filename: file },
    );
    return module.exports;
}
test("server mapping configuration uses the shipped JSON and nested demo field/region mappings", () => {
    const raw = JSON.parse(fs.readFileSync(path.join(root, "config/model-mappings.json"), "utf8"));
    const configured = load(path.join(root, "lib/model-mappings.server.ts")).contentfulModelMappings;
    assert.deepEqual(Object.keys(configured).sort(), Object.keys(raw).sort());
    assert.equal(configured.sfnextDemoAboutUsCard.renderer, raw.sfnextDemoAboutUsCard.renderer);
    assert.equal(configured.sfnextDemoAboutUsCard.fields.imageUrl, "image.fields.file.url");
    assert.equal(configured.sfnextDemoAboutUs.regions.headline, "headline");
});
test("invalid mapping objects cannot initialize server configuration and an empty object disables models", () => {
    const wrapper = path.join(root, "lib/model-mappings.server.ts");
    assert.throws(() => load(wrapper, []), /JSON object/);
    assert.throws(() => load(wrapper, { article: { renderer: "invalid" } }), /renderer/);
    assert.equal(Object.keys(load(wrapper, {}).contentfulModelMappings).length, 0);
});

test("MRT mappings require explicit configuration without default fallback", () => {
    const parser = load(path.join(root, "lib/mappings.ts"));
    assert.equal(Object.keys(parser.parseMappings({})).length, 0);
    assert.equal(parser.DEFAULT_MAPPINGS, undefined);
});

for (const [caseName, raw] of [
    ["undefined", undefined],
    ["null", null],
    ['""', ""],
    ['" "', "  "],
    ["false", false],
    ["[]", []],
    ['"null"', "null"],
    ['"[]"', "[]"],
]) {
    test(`MRT mappings require explicit configuration without default fallback: ${caseName}`, () => {
        const parser = load(path.join(root, "lib/mappings.ts"));
        {
            assert.throws(() => parser.parseMappings(raw));
        }

        assert.equal(Object.keys(parser.parseMappings({})).length, 0);
        assert.equal(parser.DEFAULT_MAPPINGS, undefined);
    });
}

for (const [caseName, raw] of [
    ["null", null],
    ['""', ""],
    ['" "', "  "],
    ["false", false],
]) {
    test(`server mapping wrapper rejects invalid configuration: ${caseName}`, () => {
        const parser = load(path.join(root, "lib/mappings.ts"));
        assert.equal(Object.keys(parser.parseMappings({})).length, 0);
        assert.equal(parser.DEFAULT_MAPPINGS, undefined);
        const wrapper = path.join(root, "lib/model-mappings.server.ts");
        {
            assert.throws(() => load(wrapper, raw));
        }
    });
}

for (const [caseName, makeInput] of [
    ["object", (raw) => raw],
    ["serialized JSON", (raw) => JSON.stringify(raw)],
]) {
    test(`MRT mappings have no BM model count or serialized size limit: ${caseName}`, () => {
        const parser = load(path.join(root, "lib/mappings.ts"));
        const raw = Object.fromEntries(
            Array.from({ length: 201 }, (_, index) => [`model${index}`, { renderer: "Content.card" }]),
        );
        raw.model0.defaults = { body: "é".repeat(655361) };
        {
            const configured = parser.parseMappings(makeInput(raw));
            assert.equal(Object.keys(configured).length, 201);
            assert.equal(configured.model0.defaults.body.length, 655361);
        }
    });
}

for (const [caseName, value] of [
    ["dotted entry", "entry.v2"],
    ["dotted asset", "image.v2"],
    ["long provider ID", "a".repeat(129)],
]) {
    test(`resource ID boundary accepts ${caseName}`, () => {
        const { isContentfulResourceId } = load(path.join(root, "lib/resource-id.ts"));
        assert.equal(isContentfulResourceId(value), true);
    });
}
for (const [caseName, value] of [
    ["blank", ""],
    ["selection object", { entryId: "entry.v2" }],
    ["path", "../entry"],
    ["current-directory token", "."],
    ["parent-directory token", ".."],
    ["query", "entry?secret=token"],
    ["credential parameters", "entry&token=secret"],
    ["URL", "https://example.com/entry"],
]) {
    test(`resource ID boundary rejects ${caseName}`, () => {
        const { isContentfulResourceId } = load(path.join(root, "lib/resource-id.ts"));
        assert.equal(isContentfulResourceId(value), false);
    });
}
