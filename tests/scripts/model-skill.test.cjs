"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const os = require("node:os");
const ts = require("typescript");

const overlay = path.resolve(__dirname, "../../package/storefront-next");

function loadDataModule(file) {
    const module = { exports: {} };
    const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    new vm.Script(outputText, { filename: file }).runInNewContext({ module, exports: module.exports });
    return module.exports;
}

// Capture the documented migration DSL without contacting Contentful or simulating its server validation.
function captureModel(create) {
    const models = [];
    const setters = (definition, keys) =>
        Object.fromEntries(
            keys.map((key) => [
                key,
                function (value) {
                    definition[key] = value;
                    return this;
                },
            ]),
        );
    create({
        createContentType(id) {
            const model = { id, fields: [] };
            models.push(model);
            return {
                ...setters(model, ["name", "description", "displayField"]),
                createField(fieldId) {
                    const field = { id: fieldId };
                    model.fields.push(field);
                    return setters(field, ["name", "type", "required", "localized", "linkType", "validations"]);
                },
            };
        },
    });
    assert.equal(models.length, 1);
    return models[0];
}

test("copied model-creation example supplies compatible values to the actual storefront parser and adapter", (t) => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-model-skill-"));
    t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
    fs.cpSync(overlay, temp, { recursive: true });
    const skill = path.join(temp, ".claude/skills/generate-contentful-models");
    const model = captureModel(require(path.join(skill, "assets/create-promotion.cjs")));
    const mappings = JSON.parse(fs.readFileSync(path.join(skill, "assets/promotion-mappings.json"), "utf8"));
    const lib = path.join(temp, "src/extensions/contentful/lib");
    const { parseMappings } = loadDataModule(path.join(lib, "mappings.ts"));
    const { adaptContentfulProps } = loadDataModule(path.join(lib, "props.ts"));
    const parsed = parseMappings(mappings);
    assert.ok(Object.hasOwn(parsed, model.id));
    const fields = Object.fromEntries(model.fields.map((field) => [field.id, field]));
    assert.equal(fields[model.displayField].type, "Symbol");
    assert.equal(fields[model.displayField].required, true);
    assert.equal(fields.body.type, "Text");
    assert.equal(fields.image.type, "Link");
    assert.equal(fields.image.linkType, "Asset");
    assert.deepEqual(fields.image.validations, [{ linkMimetypeGroup: ["image"] }]);
    assert.equal(parsed[model.id].defaults.showBorder, false);
    assert.equal(parsed[model.id].defaults.showBackground, false);
    assert.ok(model.fields.every((field) => field.localized === false));

    const assets = new Map([
        [
            "image-id",
            { fields: { file: { url: "//images.ctfassets.net/example.jpg" }, description: "Image description" } },
        ],
    ]);
    const entry = {
        sys: { id: "promotion-id", contentType: { sys: { id: model.id } } },
        fields: {
            title: "Promotion title",
            body: "Plain text supporting copy",
            image: { sys: { type: "Link", linkType: "Asset", id: "image-id" } },
        },
    };
    const adapted = adaptContentfulProps(entry, assets, parsed);
    assert.equal(adapted.renderer, "Content.contentCard");
    assert.deepEqual(JSON.parse(JSON.stringify(adapted.props)), {
        title: "Promotion title",
        description: "Plain text supporting copy",
        imageUrl: "//images.ctfassets.net/example.jpg",
        imageAlt: "Image description",
        showBorder: false,
        showBackground: false,
    });
});
