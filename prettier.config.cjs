module.exports = {
    printWidth: 120,
    tabWidth: 4,
    plugins: ["@prettier/plugin-xml"],
    overrides: [
        { files: "src/package/cartridges/**/*.{js,ts}", options: { trailingComma: "es5" } },
        { files: "src/package/cartridges/**/cartridge/static/**/*.{js,ts}", options: { trailingComma: "all" } },
        {
            files: "src/package/cartridges/**/cartridge/static/**/*.ts",
            options: { htmlWhitespaceSensitivity: "strict" },
        },
        { files: ["*.json", "*.jsonc", "*.yml", "*.yaml", "*.md"], options: { tabWidth: 2 } },
        { files: "*.xml", options: { tabWidth: 2, xmlWhitespaceSensitivity: "strict" } },
    ],
};
