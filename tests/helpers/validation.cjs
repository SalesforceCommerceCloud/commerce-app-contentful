const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { validateIsmlContracts } = require("../../tools/validation/validate-isml.cjs");
const repository = path.resolve(__dirname, "../..");
function isml(file, fix = false) {
    const run = (flag) =>
        spawnSync(process.execPath, [require.resolve("isml-linter/bin/isml-linter.js"), flag, file], {
            cwd: repository,
            encoding: "utf8",
        });
    if (fix) {
        const result = run("--autofix");
        if (result.status !== 0) {
            return { valid: false, result };
        }
    }
    const result = run("--build");
    return { valid: result.status === 0 && validateIsmlContracts([file]).length === 0, result };
}
async function validateCartridges(root) {
    const result = spawnSync(
        process.execPath,
        [
            path.join(repository, "node_modules/@salesforce/b2c-cli/bin/run.js"),
            "validate",
            path.join(root, "package"),
            "--json",
        ],
        {
            cwd: repository,
            encoding: "utf8",
        },
    );
    // Run both halves independently so one fixture can assert multiple failures.
    const errors = await require("../../tools/validation/validate-cartridges.cjs").validateCartridges(root);
    if (result.status !== 0) {
        const report = JSON.parse(result.stdout);
        for (const file of report.results.filter((entry) => entry.status === "fail")) {
            const diagnostics = file.errors.map((error) => `line ${error.line}: ${error.message}`).join("; ");
            errors.push(`${path.relative(root, file.filePath)}: ${diagnostics || file.reason}`);
        }
    }
    return errors;
}
module.exports = {
    validateTemplate: (file) => isml(file),
    formatTemplate: (file) => isml(file, true),
    validateCartridges,
};
