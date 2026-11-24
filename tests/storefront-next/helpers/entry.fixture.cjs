/**
 * Copyright 2026 Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require(process.env.TYPESCRIPT_PATH || "typescript");
const { packageRoot: root } = require("../../helpers/package.cjs");

const repositoryRoot = path.resolve(__dirname, "../../..");

const ext = "storefront-next/src/extensions/contentful/";

const cart = "cartridges/site_cartridges/int_contentful/cartridge/";

const diagnosticEvents = [];

const quietLogger = Object.fromEntries(
    ["error", "warn", "info", "debug"].map((level) => [
        level,
        (event, ...details) => diagnosticEvents.push({ level, event, details }),
    ]),
);

function load(file, globals = {}, mocks = {}) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    const js = /\.tsx?$/.test(file)
        ? ts.transpileModule(source, {
              compilerOptions: {
                  module: ts.ModuleKind.CommonJS,
                  esModuleInterop: false,
                  ignoreDeprecations: "6.0",
                  target: ts.ScriptTarget.ES2022,
                  jsx: ts.JsxEmit.ReactJSX,
                  experimentalDecorators: true,
              },
          }).outputText
        : source;
    const exports = {};
    const context = {
        module: { exports },
        exports,
        console,
        URL,
        URLSearchParams,
        AbortSignal,
        Request,
        Response,
        Buffer,
        process: { env: {} },
        setTimeout,
        clearTimeout,
        require(id) {
            if (id in mocks) {
                return mocks[id];
            }
            if (id === "@/lib/utils.server") {
                return { getSite: (context) => ({ locale: context.locale || "en-US" }) };
            }
            if (id === "@/extensions/contentful/lib/model-mappings.server") {
                return { contentfulModelMappings: configuredMappings };
            }
            if (id === "node:crypto") {
                return require("node:crypto");
            }
            if (id.endsWith("preview-settings.server")) {
                return load(`${ext}lib/preview-settings.server.ts`, globals, mocks);
            }
            if (id.endsWith("preview-csp.server")) {
                return load(`${ext}lib/preview-csp.server.ts`, globals, mocks);
            }
            if (id.endsWith("content-preview.server")) {
                return load(`${ext}lib/content-preview.server.ts`, globals, mocks);
            }
            if (id.endsWith("content-preview-types")) {
                return load(`${ext}lib/content-preview-types.ts`, globals, mocks);
            }
            if (id === "@/extensions/contentful/lib/content-preview") {
                return {
                    useContentfulInspector: () => () => ({}),
                    ContentfulSourceContext: { Provider: () => {} },
                };
            }
            if (id === "@/extensions/contentful/lib/load-entry.server") {
                return load(`${ext}lib/load-entry.server.ts`, globals, mocks);
            }
            if (id === "dw/system/Logger") {
                return { getLogger: () => quietLogger };
            }
            if (id === "dw/system/Site") {
                return { getCurrent: () => ({ getID: () => "TestSite" }) };
            }
            if (id === "../diagnostics" || id === "int_contentful/cartridge/scripts/diagnostics") {
                return load(`${cart}scripts/diagnostics.js`);
            }
            if (id.endsWith("locale.server")) {
                return load(`${ext}lib/locale.server.ts`, globals, mocks);
            }
            if (id === "@salesforce/storefront-next-runtime/site-context") {
                return { siteContext: "site-context" };
            }
            if (id.endsWith("request.server")) {
                return load(`${ext}lib/request.server.ts`, globals, mocks);
            }
            if (id.endsWith("resource-id")) {
                return load(`${ext}lib/resource-id.ts`, globals, mocks);
            }
            if (id.endsWith("diagnostics")) {
                return load(`${ext}lib/diagnostics.ts`);
            }
            if (id === "@/extensions/contentful/lib/component-tree") {
                return load(`${ext}lib/component-tree.ts`);
            }
            if (id === "@salesforce/storefront-next-runtime/design/react/core") {
                return { EmbeddedSubtreeProvider: () => {} };
            }
            if (id === "@/components/region") {
                return { Region: () => {} };
            }
            if (id === "@/lib/page-designer/registry") {
                return { registry: { has: () => true, hasLoaders: () => false, loadAndRegister: async () => {} } };
            }
            if (id === "@/lib/logger") {
                return { createLogger: () => quietLogger };
            }
            throw new Error(`Unexpected import: ${id}`);
        },
        ...globals,
    };
    vm.runInNewContext(js, context, { filename: file });
    return context.module.exports;
}

const json = (value) => JSON.parse(JSON.stringify(value));

const entry = (id, model = "featurePanel") => ({
    sys: { id, contentType: { sys: { id: model } } },
    fields: { heading: "Heading", image: { sys: { type: "Link", linkType: "Asset", id: "asset1" } } },
});

const payload = (id) => ({
    items: [entry(id)],
    includes: {
        Asset: [
            {
                sys: { id: "asset1" },
                fields: { file: { url: "//images.ctfassets.net/image.jpg" }, description: "Alt" },
            },
        ],
    },
});

const config = { spaceId: "space", environment: "master", host: "cdn.contentful.com", previewMode: false };

const mappings = load(`${ext}lib/mappings.ts`);

const shippedMappings = JSON.parse(fs.readFileSync(path.join(root, ext, "config/model-mappings.json"), "utf8"));

// Synthetic direct-prop renderers exercise adapter/region contracts independently of bundled demo views.
const fixtureMappings = {
    featurePanel: {
        renderer: "Contentful.featurePanel",
        fields: { heading: "heading", imageUrl: "image.fields.file.url", imageAlt: "image.fields.description" },
        defaults: { align: "center" },
    },
    sectionPanel: {
        renderer: "Contentful.sectionPanel",
        fields: {
            heading: "heading",
            body: "body",
            imageUrl: "image.fields.file.url",
            imageAlt: "image.fields.description",
        },
        regions: { cta: "ctaContent" },
        defaults: { imagePosition: "left" },
    },
    textPanel: {
        renderer: "Contentful.textPanel",
        fields: { heading: "heading", body: "body" },
        defaults: { body: "" },
    },
};

const configuredMappings = mappings.parseMappings(fixtureMappings);

const propsAdapter = load(`${ext}lib/props.ts`);

function client(fetch) {
    return load(`${ext}lib/entry.server.ts`, { fetch }, { "./props": propsAdapter, "./mappings": mappings });
}
module.exports = {
    repositoryRoot,
    ext,
    quietLogger,
    load,
    json,
    entry,
    payload,
    config,
    mappings,
    shippedMappings,
    fixtureMappings,
    configuredMappings,
    propsAdapter,
    client,
};
