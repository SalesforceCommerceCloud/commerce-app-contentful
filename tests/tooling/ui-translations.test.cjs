"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { XMLParser } = require("fast-xml-parser");

const root = path.resolve(__dirname, "../..");
const locales = ["ar-MA", "de", "es", "fr", "it", "ja", "ko", "nl", "pl", "pt", "zh-CN", "zh-TW"];
const cartridges = "src/package/cartridges";
const englishBundles = fs
    .readdirSync(path.join(root, cartridges), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".properties") && !path.basename(file).includes("_"));

/** Read the project's single-line UTF-8 properties format without hiding duplicate keys. */
function properties(filename) {
    const entries = fs
        .readFileSync(filename, "utf8")
        .split(/\r?\n/)
        .filter((line) => line && !line.startsWith("#"))
        .map((line) => {
            const separator = line.indexOf("=");
            return [line.slice(0, separator), line.slice(separator + 1)];
        });
    const result = Object.fromEntries(entries);
    if (entries.length !== Object.keys(result).length) {
        throw new Error(`Duplicate properties key in ${filename}`);
    }
    return result;
}
const placeholders = (text) => (text.match(/\{\d+(?:,number,0)?\}/g) || []).sort();

for (const file of englishBundles) {
    const english = properties(path.join(root, cartridges, file));
    for (const locale of locales) {
        const translatedFile = file.replace(/\.properties$/, `_${locale.replaceAll("-", "_")}.properties`);
        const name = `${locale} ${file}`;
        test(`${name} supplies every English message`, () => {
            const translated = properties(path.join(root, cartridges, translatedFile));
            assert.deepEqual(
                Object.keys(english).filter((key) => !Object.hasOwn(translated, key)),
                [],
            );
        });
        test(`${name} has no empty translations`, () => {
            const translated = properties(path.join(root, cartridges, translatedFile));
            assert.deepEqual(
                Object.keys(translated).filter((key) => !translated[key].trim()),
                [],
            );
        });
        test(`${name} preserves substitution contracts`, () => {
            const translated = properties(path.join(root, cartridges, translatedFile));
            assert.deepEqual(
                Object.keys(english).map((key) => [key, placeholders(translated[key])]),
                Object.keys(english).map((key) => [key, placeholders(english[key])]),
            );
        });
        test(`${name} only adds recognized plural forms`, () => {
            const translated = properties(path.join(root, cartridges, translatedFile));
            const unexpected = Object.keys(translated)
                .filter((key) => !Object.hasOwn(english, key))
                .filter(
                    (key) =>
                        !/\.(zero|two|few|many)$/.test(key) ||
                        !Object.hasOwn(english, key.replace(/\.[^.]+$/, ".other")),
                );
            assert.deepEqual(unexpected, []);
        });
        test(`${name} ships unchanged in the assembled cartridge`, () => {
            assert.equal(
                fs.readFileSync(path.join(root, "dist/package/cartridges", translatedFile), "utf8"),
                fs.readFileSync(path.join(root, cartridges, translatedFile), "utf8"),
            );
        });
    }
}

/** Discover localized XML siblings, including untranslated single-element groups. */
function xmlGroups(node, location = "") {
    const groups = [];
    for (const [key, value] of Object.entries(node)) {
        const siblings = [value].flat();
        const labels = siblings.filter((item) => item && typeof item === "object" && Object.hasOwn(item, "@_xml:lang"));
        if (labels.some((item) => item["@_xml:lang"] === "x-default")) {
            groups.push({ location: `${location}/${key}`, labels });
        }
        for (const [index, item] of siblings.entries()) {
            if (item && typeof item === "object") {
                groups.push(...xmlGroups(item, `${location}/${key}[${index}]`));
            }
        }
    }
    return groups;
}
for (const file of [
    "src/package/cartridges/bm_cartridges/bm_contentful/cartridge/bm_extensions.xml",
    "package/impex/install/meta/system-objecttype-extensions.xml",
]) {
    const groups = xmlGroups(
        new XMLParser({ ignoreAttributes: false }).parse(fs.readFileSync(path.join(root, file), "utf8")),
    );
    for (const group of groups) {
        test(`${file} ${group.location} supplies every BM language`, () => {
            assert.deepEqual(
                group.labels
                    .map((item) => item["@_xml:lang"])
                    .filter((locale) => locale !== "x-default")
                    .sort(),
                locales.slice().sort(),
            );
        });
        test(`${file} ${group.location} has no empty translated labels`, () => {
            assert.deepEqual(
                group.labels.filter((item) => !String(item["#text"] || "").trim()),
                [],
            );
        });
    }
}

const extension = "package/storefront-next/src/extensions/contentful/locales";
const english = JSON.parse(fs.readFileSync(path.join(root, extension, "en-US/translations.json"), "utf8"));
for (const locale of [
    ...locales,
    "en-GB",
    "it-IT",
    "de-DE",
    "es-ES",
    "fr-FR",
    "ja-JP",
    "ko-KR",
    "nl-NL",
    "pl-PL",
    "pt-PT",
    "da-DK",
    "fi-FI",
    "nb-NO",
    "sv-SE",
]) {
    test(`${locale} storefront error messages match the English key contract`, () => {
        const translated = JSON.parse(fs.readFileSync(path.join(root, extension, locale, "translations.json"), "utf8"));
        assert.deepEqual(Object.keys(translated).sort(), Object.keys(english).sort());
    });
    test(`${locale} storefront error messages are nonempty`, () => {
        const translated = JSON.parse(fs.readFileSync(path.join(root, extension, locale, "translations.json"), "utf8"));
        assert.deepEqual(
            Object.keys(translated).filter((key) => !translated[key].trim()),
            [],
        );
    });
}

for (const locale of locales) {
    const picker = path.join(
        root,
        cartridges,
        "bm_cartridges/bm_contentful/cartridge/templates/resources",
        `contentfulPicker_${locale.replaceAll("-", "_")}.properties`,
    );
    const requiredCategories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    for (const family of [
        "entry.matches",
        "entry.matchesMore",
        "entry.recent",
        "entry.recentMore",
        "image.results",
        "image.resultsMore",
        "video.results",
        "video.resultsMore",
    ]) {
        test(`${locale} ${family} supplies every CLDR plural category`, () => {
            const translated = properties(picker);
            assert.deepEqual(
                requiredCategories.filter((category) => !Object.hasOwn(translated, `${family}.${category}`)),
                [],
            );
        });
        for (const category of requiredCategories) {
            test(`${locale} ${family}.${category} preserves the visible count`, () => {
                assert.deepEqual(placeholders(properties(picker)[`${family}.${category}`]), ["{0}"]);
            });
        }
    }
}

for (const file of [
    "bm_cartridges/bm_contentful/cartridge/templates/resources/contentfulManagement",
    "bm_cartridges/bm_contentful/cartridge/templates/resources/contentfulPicker",
    "site_cartridges/int_contentful/cartridge/templates/resources/contentfulHealth",
]) {
    test(`${file} explicit English UI anchor matches its fallback bundle`, () => {
        assert.equal(
            fs.readFileSync(path.join(root, cartridges, `${file}_en.properties`), "utf8"),
            fs.readFileSync(path.join(root, cartridges, `${file}.properties`), "utf8"),
        );
    });
    test(`${file} explicit English UI anchor ships unchanged`, () => {
        assert.equal(
            fs.readFileSync(path.join(root, "dist/package/cartridges", `${file}_en.properties`), "utf8"),
            fs.readFileSync(path.join(root, cartridges, `${file}_en.properties`), "utf8"),
        );
    });
}
