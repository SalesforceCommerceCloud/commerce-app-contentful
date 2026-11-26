"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { JSDOM } = require("jsdom");
const root = path.resolve(__dirname, "../../package/storefront-next/src/extensions/contentful");

/** Execute the shipped route while replacing only the consumer's module boundaries. */
function renderView(file, exportName, props = {}) {
    const translations = JSON.parse(fs.readFileSync(path.join(root, "locales/fr/translations.json"), "utf8"));
    const namespaces = [];
    const imports = {
        react: React,
        "react-router": {},
        "@/lib/decorators/component": { Component: () => (value) => value },
        "@/lib/decorators/region-definition": { RegionDefinition: () => (value) => value },
        "@/components/product-carousel/carousel": {},
        "@/components/product-carousel": {},
        "@/components/home/popular-categories": {},
        "@/extensions/contentful/lib/content-preview": { useContentfulInspector: () => () => ({}) },
        "react-i18next": {
            useTranslation: (namespace) => {
                namespaces.push(namespace);
                return { t: (key) => translations[key] };
            },
        },
        "react/jsx-runtime": require("react/jsx-runtime"),
        "@/components/contentful-content": {},
        "@/components/content-preview-provider": {},
        "@/components/seo-meta": {},
        "@/components/link": { Link: ({ to, children }) => React.createElement("a", { href: to }, children) },
        "@/extensions/contentful/lib/load-entry.server": {},
        "@/extensions/contentful/lib/about-us-demo": {},
        "@/extensions/contentful/lib/home-demo": {},
        "@/extensions/contentful/lib/home-commerce.server": {},
        "@/extensions/contentful/lib/home-commerce": { useContentfulHomeCommerce: () => undefined },
        "@/extensions/contentful/lib/locale.server": {},
        "@/extensions/contentful/lib/content-preview.server": {},
        "@/extensions/contentful/lib/entry.server": {},
        "@/utils/canonical-url": {},
    };
    const module = { exports: {} };
    const source = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(source, {
        module,
        exports: module.exports,
        require(id) {
            if (!Object.hasOwn(imports, id)) {
                throw new Error(`Unexpected import: ${id}`);
            }
            return imports[id];
        },
    });
    const dom = new JSDOM(renderToStaticMarkup(React.createElement(module.exports[exportName], props)));
    return {
        namespaces,
        translations,
        messages: Array.from(dom.window.document.querySelectorAll("h1,p,a"), (element) => element.textContent),
    };
}

for (const { route, keys } of [
    { route: "_app.contentful-about-us.tsx", keys: ["aboutUnavailable", "demoUnavailable", "returnToStore"] },
    { route: "_app.contentful-home.tsx", keys: ["homeUnavailable", "demoUnavailable", "returnToStore"] },
    { route: "_empty.contentful-preview.tsx", keys: ["previewUnavailable"] },
]) {
    test(`${route} renders the translated error screen`, () => {
        const result = renderView(`routes/${route}`, "ErrorBoundary");
        assert.deepEqual(
            result.messages,
            keys.map((key) => result.translations[key]),
        );
    });
    test(`${route} requests the Contentful extension namespace`, () => {
        assert.deepEqual(renderView(`routes/${route}`, "ErrorBoundary").namespaces, ["extContentful"]);
    });
}

for (const component of ["products", "categories"]) {
    const file = `../../components/contentful-home-${component}/index.tsx`;
    test(`${component} section uses the localized fallback when no authored message exists`, () => {
        const result = renderView(file, "default");
        assert.deepEqual(result.messages, [result.translations.sectionUnavailable]);
    });
    test(`${component} section preserves the authored Contentful failure message`, () => {
        assert.deepEqual(renderView(file, "default", { failureMessage: "Authored message" }).messages, [
            "Authored message",
        ]);
    });
}
