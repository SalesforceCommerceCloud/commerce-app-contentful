"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const guide = fs.readFileSync(path.join(__dirname, "../../docs/storefront-components.md"), "utf8");
const examples = [...guide.matchAll(/```tsx\n([\s\S]*?)\n```/g)].map((match) => match[1]);

test("direct embedding guide provides four complete route examples", () => {
    assert.equal(examples.length, 4);
});

for (const { name, index, kinds, contentIds } of [
    { name: "image", index: 0, kinds: ["image"], contentIds: [] },
    { name: "video with poster", index: 1, kinds: ["video"], contentIds: [] },
    { name: "mapped content", index: 2, kinds: ["content"], contentIds: ["route-content-section"] },
    { name: "combined campaign", index: 3, kinds: ["content", "image", "video"], contentIds: ["campaign-content"] },
]) {
    test(`direct embedding ${name} example passes IDs and complete helper data to components`, async () => {
        const context = {};
        const calls = [];
        const rendered = [];
        const helper = (kind) => async (args) => {
            calls.push({ kind, args });
            return { kind };
        };
        const component =
            (kind) =>
            ({ data, component }) => {
                rendered.push({ kind, data, component });
                return React.createElement("section", { "data-contentful-kind": data.kind });
            };
        const imports = {
            "react-router": { useLoaderData: () => loaderData },
            "react/jsx-runtime": require("react/jsx-runtime"),
            "@/components/contentful-content": { default: component("content") },
            "@/components/contentful-image": { default: component("image") },
            "@/components/contentful-video": { default: component("video") },
            "@/extensions/contentful/lib/load-entry.server": { loadContentfulEntry: helper("content") },
            "@/extensions/contentful/lib/load-image.server": { loadContentfulImage: helper("image") },
            "@/extensions/contentful/lib/load-video.server": { loadContentfulVideo: helper("video") },
        };
        const module = { exports: {} };
        const compiled = ts.transpileModule(examples[index], {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                esModuleInterop: false,
                ignoreDeprecations: "6.0",
                jsx: ts.JsxEmit.ReactJSX,
                target: ts.ScriptTarget.ES2022,
            },
        }).outputText;
        vm.runInNewContext(compiled, {
            module,
            exports: module.exports,
            require: (name) => {
                assert.ok(name in imports, `Unexpected documentation import: ${name}`);
                return imports[name];
            },
        });
        const loaderData = await module.exports.loader({ context });
        const html = renderToStaticMarkup(React.createElement(module.exports.default));
        assert.deepEqual(calls.map(({ kind }) => kind).sort(), kinds);
        assert.equal(calls.length, Object.keys(loaderData).length);
        assert.ok(calls.every(({ args }) => args.context === context));
        assert.ok(calls.filter(({ kind }) => kind === "content").every(({ args }) => typeof args.entryId === "string"));
        assert.ok(calls.filter(({ kind }) => kind !== "content").every(({ args }) => typeof args.assetId === "string"));
        assert.ok(calls.every(({ args }) => !("componentData" in args) && !("token" in args)));
        assert.ok(rendered.every(({ kind, data }) => data === loaderData[kind]));
        assert.deepEqual(
            rendered.filter(({ kind }) => kind === "content").map(({ component }) => component.id),
            contentIds,
        );
        assert.ok(kinds.every((kind) => html.includes(`data-contentful-kind="${kind}"`)));
    });
}
