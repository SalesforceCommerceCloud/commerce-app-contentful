import local from "./index.cjs";
import commerce from "../../commerce-klaus.config.js";

// Enforce ES5 output syntax and package module resolution; source lint retains runtime/API restrictions.
export default [
    {
        files: ["dist/package/cartridges/**/*.js"],
        ignores: ["dist/package/cartridges/**/cartridge/static/**"],
        languageOptions: { ecmaVersion: 5, sourceType: "script" },
        plugins: { local },
        rules: {
            "local/module-exists": [
                "error",
                {
                    cartridgesDir: "dist/package/cartridges",
                    cartridgePath: commerce.cartridgePath,
                },
            ],
        },
    },
];
