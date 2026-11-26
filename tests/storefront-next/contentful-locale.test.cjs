const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const file = path.resolve(__dirname, "../../package/storefront-next/src/extensions/contentful/lib/locale.server.ts");
const siteContext = Symbol("siteContext");
const moduleValue = { exports: {} };
vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
        module: moduleValue,
        exports: moduleValue.exports,
        require(id) {
            if (id === "@salesforce/storefront-next-runtime/site-context") {
                return { siteContext };
            }
            if (id === "@/lib/utils.server") {
                return { getSite: (context) => ({ locale: context.get(siteContext)?.locale?.id }) };
            }
            throw new Error(`Unexpected import ${id}`);
        },
    },
);
const { getContentfulLocale } = moduleValue.exports;
const context = (locale, defaultLocale) => ({
    get: (key) => {
        assert.equal(key, siteContext);
        return { locale: { id: locale }, site: { defaultLocale } };
    },
});
for (const [caseName, locale] of [
    ['"fr-FR"', "fr-FR"],
    ['"en-US"', "en-US"],
    ['"en_US"', "en_US"],
]) {
    test(`explicit storefront locale is preserved without language conversion: ${caseName}`, () => {
        {
            assert.equal(getContentfulLocale(context(locale, "en-GB")), locale);
        }
    });
}
test("Page Designer default sentinel resolves to the current site's configured default locale", () => {
    assert.equal(getContentfulLocale(context("default", "en-US")), "en-US");
    assert.equal(getContentfulLocale(context("default", "fr-FR")), "fr-FR");
});
for (const [caseName, [locale, fallback]] of [
    ['[undefined, "en-US"]', [undefined, "en-US"]],
    ['["default", undefined]', ["default", undefined]],
    ['["default", "default"]', ["default", "default"]],
    ['["default", "*"]', ["default", "*"]],
    ['["", "en-US"]', ["", "en-US"]],
]) {
    test(`missing or unresolved default locale cannot become a Contentful request: ${caseName}`, () => {
        {
            assert.throws(() => getContentfulLocale(context(locale, fallback)), /storefront locale/);
        }
    });
}
