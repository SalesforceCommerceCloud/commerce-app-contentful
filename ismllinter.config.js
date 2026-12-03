module.exports = {
    rootDir: "./src/package/cartridges",
    ignoreUnparseable: false,
    disableTreeParse: false,
    // eslint-to-isscript requires legacy ESLint configuration and must remain disabled
    // while the scoped override shares this repository's current ESLint version.
    rules: {
        "no-git-conflict": {},
        "no-import-package": {},
        "no-require-in-loop": {},
        "no-trailing-spaces": {},
        "no-space-only-lines": {},
        "no-tabs": {},
        "one-element-per-line": { except: ["non-tag"] },
        indent: {
            value: 4,
            attributeOffset: 4,
            standAloneClosingChars: {
                nonSelfClosingTag: "never",
                selfClosingTag: "never",
                quote: "never",
            },
        },
    },
};
