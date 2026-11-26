module.exports = {
    rootDir: "./src/package/cartridges",
    ignoreUnparseable: false,
    disableTreeParse: false,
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
