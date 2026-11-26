import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import { fixtureRequire } from "../../helpers/environment.cjs";
import { browserMessages, initialize } from "./helpers/localization-units.fixture.cjs";
const { catalog } = fixtureRequire("./helpers/localization.cjs");
const { cartridgesRoot } = fixtureRequire("./helpers/package.cjs");
interface Metadata {
    name: string;
    attribute_definition_groups?: { attribute_definitions?: { id: string; name: string; description: string }[] }[];
}

describe("Page Designer metadata localization contract", () => {
    const root = path.join(cartridgesRoot, "site_cartridges/int_contentful/cartridge/experience/components");
    for (const file of fs
        .readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((name) => name.endsWith(".json"))) {
        const definition = JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) as Metadata;
        const bundleName = `experience/components/${file.replace(/\.json$/, "")}`;
        test(`${file} has a translated component name`, () => {
            assert.equal(catalog(bundleName).name, definition.name);
        });
        for (const group of definition.attribute_definition_groups || []) {
            for (const field of group.attribute_definitions || []) {
                for (const property of ["name", "description"] as const) {
                    test(`${file} ${field.id} has a translated ${property}`, () => {
                        assert.equal(
                            catalog(bundleName)[`attribute_definition.${field.id}.${property}`],
                            field[property],
                        );
                    });
                }
            }
        }
    }
});

describe("server initializer to browser localization integration", () => {
    test("formats a localized count from the serialized editor configuration", () => {
        const config = initialize("ar", { contentfulPicker: { "video.results.few": "قليل: {0}" } });
        assert.equal(
            browserMessages(config).count("video.results", 3),
            `قليل: ${new Intl.NumberFormat("ar").format(3)}`,
        );
    });
});
