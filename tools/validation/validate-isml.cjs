#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const config = require("../../ismllinter.config.js");

// Complement isml-linter with required-input checks and the repository's
// supported ISML expression and fragment-URL patterns.
function validateIsmlContracts(inputs = [config.rootDir]) {
    const errors = [];
    function templatesUnder(input) {
        if (!fs.existsSync(input)) {
            errors.push(`${input}: missing ISML input`);
            return [];
        }
        if (fs.statSync(input).isDirectory()) {
            return fs.readdirSync(input).flatMap((name) => templatesUnder(path.join(input, name)));
        }
        return input.endsWith(".isml") ? [input] : [];
    }
    const templates = inputs.flatMap(templatesUnder);
    if (!templates.length) {
        errors.push("No ISML templates found.");
    }
    for (const file of templates) {
        const source = fs.readFileSync(file, "utf8");
        const mixedFragment = /\b(?:href|xlink:href)="\$\{[^}]*\}[^"{}]*#\$\{/g;
        for (const match of source.matchAll(mixedFragment)) {
            const line = source.slice(0, match.index).split("\n").length;
            errors.push(
                `${file}:${line}: Build the complete fragment URL inside one \${...} expression; raw #\${ fails ISML compilation.`,
            );
        }
    }
    return errors;
}
if (require.main === module) {
    const inputs = process.argv.slice(2).filter((argument) => !argument.startsWith("--"));
    const errors = validateIsmlContracts(inputs.length ? inputs : undefined);
    errors.forEach((error) => console.error(error));
    process.exitCode = errors.length ? 1 : 0;
}
module.exports = { validateIsmlContracts };
