import { fixtureRequire } from "../../helpers/environment.cjs";
import { test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import vm = require("node:vm");
import { XMLParser } from "fast-xml-parser";
const { packageRoot: root } = fixtureRequire("./helpers/package.cjs");

const templateDir = path.join(root, "cartridges/bm_cartridges/bm_contentful/cartridge/templates/default/contentful");
function expressions(page: string) {
    return Array.from(
        fs.readFileSync(path.join(templateDir, `${page}.isml`), "utf8").matchAll(/<isif condition="\$\{([^}]+)\}">/g),
        (match) => match[1],
    );
}
function evaluate(expression: string, data: Record<string, unknown>) {
    return vm.runInNewContext(expression, {
        pdict: { ContentfulManagement: data },
        empty: (value: unknown) => value == null || value === "",
    }) as unknown;
}
for (const page of ["Status", "Picker"]) {
    test(`${page} guards its error banner`, () => {
        assert.ok(expressions(page).find((expression) => expression.includes("ContentfulManagement.error")));
    });
    for (const [label, error, expected] of [
        ["empty", "", false],
        ["null", null, false],
        ["absent", undefined, false],
        ["present", "Settings could not be saved.", true],
    ] as const) {
        test(`${page} error guard returns Boolean ${expected} for ${label} errors`, () => {
            const expression = expressions(page).find((expression) =>
                expression.includes("ContentfulManagement.error"),
            )!;
            assert.equal(evaluate(expression, { error }), expected);
        });
    }
}
for (const [page, key] of [["Status", "connections"]] as const) {
    for (const [label, data, expected] of [
        ["absent", {}, false],
        ["present", { [key]: {} }, true],
    ] as const) {
        test(`${page} ${key} guard returns Boolean ${expected} when ${label}`, () => {
            const expression = expressions(page).find((expression) =>
                expression.endsWith(`ContentfulManagement.${key}`),
            )!;
            assert.equal(evaluate(expression, data), expected);
        });
    }
}

const install = path.join(root, "impex/install");
// Traverse heterogeneous XML data before registering independent policy checks.
function objects(node: unknown): Record<string, unknown>[] {
    if (!node || typeof node !== "object") {
        return [];
    }
    return [node as Record<string, unknown>, ...Object.values(node).flatMap(objects)];
}
for (const file of fs
    .readdirSync(install, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".xml"))) {
    test(`${file} never overwrites saved Contentful preferences`, () => {
        const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });
        const assignments = objects(parser.parse(fs.readFileSync(path.join(install, file), "utf8")))
            .map((node) => String(node["@preference-id"] || ""))
            .filter((id) => id.startsWith("contentful"));
        assert.deepEqual(assignments, []);
    });
}
for (const [key, expected] of Object.entries({
    contentfulEnvironment: "master",
    contentfulHost: "cdn.contentful.com",
    contentfulReferenceDepth: 3,
    contentfulFetchRetries: 2,
    contentfulFetchTimeoutMs: 4000,
})) {
    test(`CAP metadata retains the ${key} default`, () => {
        const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });
        const metadata = parser.parse(
            fs.readFileSync(path.join(install, "meta/system-objecttype-extensions.xml"), "utf8"),
        );
        const site = [metadata.metadata["type-extension"]]
            .flat()
            .find((type) => type["@type-id"] === "SitePreferences");
        const definition = site!["custom-attribute-definitions"]["attribute-definition"].find(
            (definition: Record<string, unknown>) => definition["@attribute-id"] === key,
        );
        assert.equal(definition["default-value"], expected);
    });
}
const base = path.join(root, "cartridges/bm_cartridges/bm_contentful/cartridge");
for (const file of fs.readdirSync(path.join(base, "pipelines"))) {
    test(`${file} uses public site selection`, () => {
        assert.doesNotMatch(fs.readFileSync(path.join(base, "pipelines", file), "utf8"), /key="SelectedSiteID"/);
    });
    test(`${file} keeps transactions with preference helpers`, () => {
        assert.doesNotMatch(
            fs.readFileSync(path.join(base, "pipelines", file), "utf8"),
            /key="Transactional" value="true"/,
        );
    });
}
for (const [name, expected] of [
    ["Content Picker label", />Content Picker<\/name>/],
    ["Start entry point", /<exec pipeline="ContentfulPicker" node="Start"/],
    ["explicit module registration", /<pipeline name="ContentfulPicker"/],
] as const) {
    test(`BM picker menu action retains ${name}`, () => {
        const xml = fs.readFileSync(path.join(base, "bm_extensions.xml"), "utf8");
        const action = xml.match(/<menuaction id="contentful-picker"[\s\S]*?<\/menuaction>/)![0];
        assert.match(action, expected);
    });
}
test("BM module registration enforces permission checks", () => {
    assert.doesNotMatch(fs.readFileSync(path.join(base, "bm_extensions.xml"), "utf8"), /NoPermissionCheck/);
});
