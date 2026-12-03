const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const ts = require("typescript");
const repository = path.resolve(__dirname, "../..");
const overlay = path.join(repository, "package/storefront-next");

function load(file, vite = {}) {
    const module = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(
        code,
        {
            module,
            exports: module.exports,
            Error,
            require(id) {
                if (id === "vite") {
                    return vite;
                }
                return id.startsWith("node:") ? require(id) : load(path.resolve(path.dirname(file), `${id}.ts`), vite);
            },
        },
        { filename: file },
    );
    return module.exports;
}
function fixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-mapping-plugin-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.cpSync(overlay, root, { recursive: true });
    return { root, file: path.join(root, "src/extensions/contentful/config/model-mappings.json") };
}
function plugin(root) {
    return load(path.join(root, "vite-plugins/contentful-mappings.ts")).contentfulMappings();
}

test("copied Vite plugin validates starter mappings at the resolved root for dev and build", (t) => {
    const { root } = fixture(t);
    const validator = plugin(root);
    assert.equal(validator.name, "contentful-mappings");
    assert.equal(validator.apply, undefined);
});
for (const [name, raw] of [
    ["empty", ""],
    ["malformed", "{broken"],
    ["null", "null"],
    ["array", "[]"],
    ["invalid renderer", '{"a":{"renderer":"invalid"}}'],
]) {
    test(`Vite plugin rejects ${name} configuration`, async (t) => {
        const { root, file } = fixture(t);
        fs.writeFileSync(file, raw);
        await assert.rejects(build(root), /Contentful mappings/);
    });
}
test("Vite plugin rejects a missing configuration without fallback", async (t) => {
    const { root, file } = fixture(t);
    fs.rmSync(file);
    await assert.rejects(build(root), /must exist/);
});
for (const [caseName, expected] of [
    ["configuration path", /Contentful mappings .*model-mappings\.json/],
    ["structural reason", /Invalid registered renderer ID/],
]) {
    test(`Vite plugin reports the ${caseName}`, async (t) => {
        const { root, file } = fixture(t);
        fs.writeFileSync(file, '{"article":{"renderer":"invalid"}}');
        await assert.rejects(build(root), expected);
    });
}
test("Vite plugin accepts mappings beyond the former total count and size limits", async (t) => {
    const { root, file } = fixture(t);
    const mappings = Object.fromEntries(
        Array.from({ length: 205 }, (_, i) => [`model${i}`, { renderer: "Contentful.featurePanel" }]),
    );
    mappings.model0.defaults = { body: "x".repeat(700000) };
    fs.writeFileSync(file, JSON.stringify(mappings));
    await assert.doesNotReject(build(root, registry(["Contentful.featurePanel"])));
});

// Use Vite's actual parser and hook scheduler for registry checks. The producer
// deliberately finishes asynchronously so ordering bugs cannot pass on stale files.
async function build(root, source) {
    const vite = await import("vite");
    const validator = load(path.join(root, "vite-plugins/contentful-mappings.ts"), vite).contentfulMappings();
    const registryFile = path.join(root, "src/lib/page-designer/static-registry.ts");
    fs.mkdirSync(path.dirname(registryFile), { recursive: true });
    fs.writeFileSync(path.join(root, "input.js"), "export const ok = true;");
    return vite.build({
        root,
        configFile: false,
        logLevel: "silent",
        // Validator comes first to prove buildStart order is independent of array order.
        plugins: [
            validator,
            {
                name: "test-registry-generator",
                async buildStart() {
                    await new Promise((resolve) => setTimeout(resolve, 10));
                    if (source !== undefined) {
                        fs.writeFileSync(registryFile, source);
                    }
                },
            },
        ],
        build: { write: false, rolldownOptions: { input: path.join(root, "input.js") } },
    });
}
function registry(ids) {
    return `import { registry } from '@/unresolved-runtime-alias';
        export function initializeRegistry(targetRegistry = registry): void {
            ${ids.map((id) => `targetRegistry.registerImporter('${id}', () => import('./missing-component'));`).join("\n")}
        }`;
}
test("real Vite build validates fresh generated registry after asynchronous generation without executing imports", async (t) => {
    const { root } = fixture(t);
    const file = path.join(root, "src/lib/page-designer/static-registry.ts");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, registry(["Content.stale"]));
    await build(
        root,
        registry(
            Object.values(
                JSON.parse(
                    fs.readFileSync(path.join(root, "src/extensions/contentful/config/model-mappings.json"), "utf8"),
                ),
            ).map((mapping) => mapping.renderer),
        ),
    );
});
test("real Vite build rejects syntactically valid but unavailable mapped renderers with model context", async (t) => {
    const { root, file } = fixture(t);
    fs.writeFileSync(file, JSON.stringify({ article: { renderer: "Content.unavailable" } }));
    await assert.rejects(
        build(root, registry(["Content.hero"])),
        /model "article" references renderer "Content.unavailable"/,
    );
});
test("real Vite build fails when a previously registered renderer is removed during generation", async (t) => {
    const { root, file } = fixture(t);
    fs.writeFileSync(file, JSON.stringify({ article: { renderer: "Content.hero" } }));
    const generated = path.join(root, "src/lib/page-designer/static-registry.ts");
    fs.mkdirSync(path.dirname(generated), { recursive: true });
    fs.writeFileSync(generated, registry(["Content.hero"]));
    await assert.rejects(build(root, registry([])), /not registered/);
});
test("real Vite build rejects missing or unsupported generated registries", async (t) => {
    const { root } = fixture(t);
    await assert.rejects(build(root), /missing generated registry/);
    await assert.rejects(build(root, "export const unrelated = true;"), /initializeRegistry is missing/);
});
test("real Vite build accepts an explicit empty mapping without a registry", async (t) => {
    const { root, file } = fixture(t);
    fs.writeFileSync(file, "{}");
    await assert.doesNotReject(build(root));
});

test("real Vite development startup validates renderer availability", async (t) => {
    const vite = await import("vite");
    const { root, file } = fixture(t);
    fs.writeFileSync(file, JSON.stringify({ article: { renderer: "Content.missing" } }));
    fs.writeFileSync(path.join(root, "input.js"), "export const ok = true;");
    const generated = path.join(root, "src/lib/page-designer/static-registry.ts");
    fs.mkdirSync(path.dirname(generated), { recursive: true });
    fs.writeFileSync(generated, registry(["Content.hero"]));
    const validator = load(path.join(root, "vite-plugins/contentful-mappings.ts"), vite).contentfulMappings();
    await assert.rejects(async () => {
        const server = await vite.createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [validator],
            server: { middlewareMode: true, watch: null },
        });
        t.after(() => server.close());
    }, /Content.missing.*not registered/);
});
