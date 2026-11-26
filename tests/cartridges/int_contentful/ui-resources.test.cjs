"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { cartridgesRoot } = require("../../helpers/package.cjs");
const bm = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge/templates/resources");
const site = path.join(cartridgesRoot, "site_cartridges/int_contentful/cartridge");

/** Model Resource's data-locale lookup while loading the actual packaged resource files. */
function harness(uiLocale, dataLocale, overrides = {}) {
    const request = { locale: uiLocale };
    const formatted = [];
    const native = {
        msg(key, bundle, fallback) {
            const names = [...new Set([`${bundle}_${dataLocale}`, `${bundle}_${dataLocale.split("_")[0]}`, bundle])];
            for (const name of names) {
                const dictionaries = [overrides[name]];
                for (const directory of [bm, path.join(site, "templates/resources")]) {
                    const file = path.join(directory, `${name}.properties`);
                    if (fs.existsSync(file)) {
                        dictionaries.push(
                            Object.fromEntries(
                                fs
                                    .readFileSync(file, "utf8")
                                    .split(/\r?\n/)
                                    .filter((line) => line && !line.startsWith("#"))
                                    .map((line) => {
                                        const separator = line.indexOf("=");
                                        return [line.slice(0, separator), line.slice(separator + 1)];
                                    }),
                            ),
                        );
                    }
                }
                for (const dictionary of dictionaries) {
                    if (dictionary && Object.hasOwn(dictionary, key)) {
                        return dictionary[key];
                    }
                }
            }
            return fallback === null ? key : fallback;
        },
    };
    const imports = {
        "dw/web/Resource": native,
        "dw/util/StringUtils": {
            format(pattern, ...values) {
                formatted.push({ pattern, values });
                return "native formatted result";
            },
        },
    };
    const module = { exports: {} };
    const filename = path.join(site, "scripts/uiResources.js");
    vm.runInNewContext(
        fs.readFileSync(filename, "utf8"),
        {
            module,
            exports: module.exports,
            request,
            require(id) {
                if (!Object.hasOwn(imports, id)) {
                    throw new Error(`Unexpected import: ${id}`);
                }
                return imports[id];
            },
        },
        { filename },
    );
    return { resources: module.exports, request, formatted, native };
}

for (const { name, ui, data, expected } of [
    { name: "Spanish UI with English data", ui: "es", data: "en_US", expected: "Configuración de Contentful" },
    {
        name: "Spanish regional UI with German data",
        ui: "es_ES",
        data: "de_DE",
        expected: "Configuración de Contentful",
    },
    {
        name: "hyphenated Spanish UI with English data",
        ui: "es-ES",
        data: "en_US",
        expected: "Configuración de Contentful",
    },
    { name: "English UI with Spanish data", ui: "en_US", data: "es_ES", expected: "Contentful Configuration" },
    { name: "unsupported UI with Spanish data", ui: "sv_SE", data: "es_ES", expected: "Contentful Configuration" },
    { name: "default UI with Spanish data", ui: "default", data: "es_ES", expected: "Contentful Configuration" },
]) {
    test(`${name} resolves interface copy independently`, () => {
        assert.equal(harness(ui, data).resources.msg("configuration.title", "contentfulManagement", null), expected);
    });
}

test("UI region overrides the language bundle", () => {
    const h = harness("es_MX", "de_DE", {
        contentfulManagement_es_MX: { "configuration.title": "Configuración de México" },
    });
    assert.equal(h.resources.msg("configuration.title", "contentfulManagement", null), "Configuración de México");
});

test("an incomplete UI region falls back per key to its language", () => {
    const h = harness("es_MX", "de_DE", { contentfulManagement_es_MX: {} });
    assert.equal(h.resources.msg("configuration.title", "contentfulManagement", null), "Configuración de Contentful");
});

test("an untranslated UI key falls back to the caller default", () => {
    assert.equal(
        harness("es_ES", "de_DE").resources.msg("missing", "contentfulManagement", "Caller fallback"),
        "Caller fallback",
    );
});

test("a missing key without a default keeps native key fallback", () => {
    assert.equal(harness("es_ES", "de_DE").resources.msg("missing", "contentfulManagement", null), "missing");
});

test("UI translations equal to their key remain valid", () => {
    const h = harness("es_ES", "de_DE", {
        contentfulManagement_es_ES: { "configuration.title": "configuration.title" },
    });
    assert.equal(h.resources.msg("configuration.title", "contentfulManagement", null), "configuration.title");
});

test("a reused helper resolves the current interface locale on each call", () => {
    const h = harness("es", "en_US");
    const spanish = h.resources.msg("configuration.title", "contentfulManagement", null);
    h.request.locale = "en_US";
    assert.deepEqual(
        [spanish, h.resources.msg("configuration.title", "contentfulManagement", null)],
        ["Configuración de Contentful", "Contentful Configuration"],
    );
});

test("server formatting receives the UI translation and native format arguments", () => {
    const h = harness("es", "en_US");
    h.resources.msgf("validation.integer", "contentfulManagement", null, "Profundidad");
    assert.deepEqual(h.formatted, [
        { pattern: "{0} debe ser un entero dentro del intervalo permitido.", values: ["Profundidad"] },
    ]);
});

test("server formatting returns the native formatter result without arguments", () => {
    assert.equal(
        harness("es", "en_US").resources.msgf("configuration.title", "contentfulManagement", null),
        "native formatted result",
    );
});

test("health messages resolve the interface language with conflicting data locale", () => {
    const translated = fs
        .readFileSync(path.join(site, "templates/resources/contentfulHealth_es.properties"), "utf8")
        .split(/\r?\n/)
        .find((line) => line.startsWith("health.configure="))
        .slice("health.configure=".length);
    assert.equal(harness("es", "en_US").resources.msg("health.configure", "contentfulHealth", null), translated);
});

test("Configuration builds Spanish screen copy while native data resources remain English", () => {
    const { cartridge } = require("../../helpers/cartridge.cjs");
    const h = harness("es", "en_US");
    const model = cartridge(
        {
            "dw/web/Resource": h.native,
            "int_contentful/cartridge/scripts/services/credentials": { get: () => null },
            "int_contentful/cartridge/scripts/previewSettings": {},
            "dw/web/URLUtils": {},
            "dw/web/CSRFProtection": { getTokenName: () => "csrf", generateToken: () => "token" },
        },
        { request: { locale: "es" } },
    )
        .load("configuration")
        .view({
            getID: () => "SpanishUIStore",
            getPreferences: () => ({ getCustom: () => ({}) }),
        });
    assert.deepEqual(
        {
            title: model.messages["configuration.title"],
            spaceLabel: model.fields.find((field) => field.id === "contentfulSpaceId").label,
        },
        {
            title: "Configuración de Contentful",
            spaceLabel: "ID del espacio",
        },
    );
});
