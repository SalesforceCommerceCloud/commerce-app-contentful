import { defineConfig } from "vite";

const source =
    "src/package/cartridges/bm_cartridges/bm_contentful/cartridge/static/default/experience/editors/contentful";
const output = source.replace(/^src\//, "dist/");

// Keep the pinned third-party runtime separate from first-party, coverage-enforced editor code.
export default defineConfig(({ mode }) => ({
    build: {
        target: "es2022",
        outDir: mode === "configuration" ? output.replace("experience/editors/contentful", "contentful") : output,
        emptyOutDir: false,
        minify: true,
        lib: {
            entry:
                mode === "configuration"
                    ? source.replace("experience/editors/contentful", "contentful/configuration.ts")
                    : `${source}/${mode}.ts`,
            name: "ContentfulEditorRuntime",
            formats: ["iife"],
            fileName: () => (mode === "runtime" ? "vendor/lit.js" : `${mode}.js`),
        },
        rolldownOptions: {
            external: mode === "runtime" ? [] : ["./runtime.js", "../experience/editors/contentful/runtime.js"],
            output: { globals: () => "ContentfulEditorRuntime" },
        },
    },
}));
