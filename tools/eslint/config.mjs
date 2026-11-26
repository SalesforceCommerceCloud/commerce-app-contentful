import js from "@eslint/js";
import local from "./index.cjs";
import commerce from "../../commerce-klaus.config.js";
import { defineConfig } from "eslint/config";
import { createRecommendedConfig, createCompatibilityConfig } from "@commerce-klaus/eslint-config-sfcc";
import globals from "globals";
import unicorn from "eslint-plugin-unicorn";
import node from "eslint-plugin-n";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

const cartridgeServer = ["src/package/cartridges/**/*.ts"];
const browserModules = ["src/package/cartridges/**/cartridge/static/**/*.ts", "tests/types/editor-contracts.ts"];
const browser = ["src/package/cartridges/**/cartridge/static/**/*.js", ...browserModules];
const nodeFiles = [
    "scripts/**/*.cjs",
    "tools/**/*.{cjs,mjs}",
    "package/storefront-next/.claude/skills/**/scripts/**/*.cjs",
    "package/storefront-next/.claude/skills/**/assets/**/*.cjs",
    "tests/**/*.cjs",
    "tests/**/*.cts",
    "eslint*.config.mjs",
    "vite*.config.mjs",
    "prettier.config.cjs",
    "commerce-klaus.config.js",
    "ismllinter.config.js",
];
const storefront = ["package/storefront-next/**/*.{ts,tsx}"];
const styleRules = {
    curly: ["error", "all"],
    "no-nested-ternary": "error",
    "no-var": "error",
    "object-shorthand": ["error", "always"],
    "prefer-template": "error",
    "prefer-arrow-callback": "error",
    "unicorn/prefer-includes": "error",
};

export default defineConfig(
    {
        ignores: [
            "node_modules/**",
            "**/dist/**",
            "**/build/**",
            "**/coverage/**",
            "**/.b2c-script-types/**",
            "**/.task/**",
        ],
    },
    {
        files: ["src/package/cartridges/**/*.{js,cjs,mjs,ds}"],
        ignores: browser,
        rules: {
            "no-restricted-syntax": [
                "error",
                {
                    selector: "Program",
                    message:
                        "Author cartridge server scripts in TypeScript so compilation and Commerce validation run.",
                },
            ],
        },
    },
    {
        files: cartridgeServer,
        ignores: browser,
        extends: [js.configs.recommended, tseslint.configs.recommended],
        plugins: { unicorn },
        rules: styleRules,
    },
    {
        files: [...cartridgeServer, ...browser, ...nodeFiles, ...storefront],
        ignores: ["tests/**"],
        plugins: { local },
        rules: { "local/prefer-module-constants": "error" },
    },
    {
        files: cartridgeServer,
        ignores: browser,
        plugins: { local },
        rules: {
            "local/module-exists": [
                "error",
                { cartridgesDir: commerce.cartridgesDir, cartridgePath: commerce.cartridgePath },
            ],
        },
    },
    // Apply Rhino safeguards after general rules, so fixes remain valid on B2C Commerce.
    ...createRecommendedConfig({ cartridgesDir: "src/package/cartridges" }).map((config) => ({
        ...config,
        files: config.files.map((pattern) => pattern.replace("*.{js,ds}", "*.ts")),
        // Browser assets use their own language profile.
        ignores: [...(config.ignores || []), ...browser],
    })),
    ...createCompatibilityConfig("22.7", { cartridgesDir: "src/package/cartridges" }).map((config) => ({
        ...config,
        files: config.files.map((pattern) => pattern.replace("*.{js,ds}", "*.ts")),
        ignores: browser,
    })),
    {
        // TypeScript lowers these operators to ES5 without additional runtime APIs.
        // Keep Rhino/API restrictions; emitted server JavaScript is parsed as ES5 separately.
        files: cartridgeServer,
        ignores: browser,
        rules: {
            "es-x/no-nullish-coalescing-operators": "off",
            "es-x/no-optional-chaining": "off",
        },
    },
    {
        // The Script pipelet calls a global execute function, without a CommonJS wrapper.
        files: ["src/package/cartridges/**/cartridge/scripts/contentful/*.ts"],
        languageOptions: { sourceType: "script" },
        rules: {
            "no-var": "off",
            "prefer-const": "off",
            "sfcc/prefer-const": "off",
            "@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^execute$", args: "none" }],
        },
    },
    {
        files: cartridgeServer,
        rules: {
            "no-undef": "off",
            "@typescript-eslint/no-require-imports": "off",
        },
    },
    {
        files: browser,
        extends: [js.configs.recommended],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "script",
            globals: { ...globals.browser, subscribe: "readonly", emit: "readonly" },
        },
        plugins: { unicorn },
        rules: { ...styleRules, "prefer-const": "error", "prefer-arrow-callback": "error" },
    },
    {
        files: browserModules,
        extends: [tseslint.configs.recommended],
        languageOptions: { sourceType: "module" },
        rules: { "no-undef": "off" },
    },
    {
        files: nodeFiles,
        extends: [js.configs.recommended, node.configs["flat/recommended"]],
        languageOptions: { globals: globals.node },
        plugins: { unicorn },
        // The copy helper intentionally supports direct execution despite a private package.
        rules: { ...styleRules, "prefer-const": "error", "n/hashbang": "off" },
    },
    {
        files: ["eslint*.config.mjs", "vite*.config.mjs", "tools/**/*.mjs"],
        languageOptions: { sourceType: "module" },
    },
    {
        files: ["tests/**/*.cts"],
        extends: [tseslint.configs.recommended],
        rules: { "@typescript-eslint/no-require-imports": "off" },
    },
    {
        files: storefront,
        extends: [js.configs.recommended, tseslint.configs.recommended],
        languageOptions: { globals: { ...globals.browser, ...globals.node } },
        plugins: { unicorn, "react-hooks": reactHooks },
        rules: {
            ...styleRules,
            "prefer-const": "error",
            "react-hooks/rules-of-hooks": "error",
            "react-hooks/exhaustive-deps": "error",
        },
    },
);
