const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "../..");
const source = path.join(root, "package/storefront-next");
function files(directory, prefix = "") {
    return fs.readdirSync(path.join(directory, prefix), { withFileTypes: true }).flatMap((entry) => {
        const relative = path.join(prefix, entry.name);
        return entry.isDirectory() ? files(directory, relative) : [relative];
    });
}
test("storefront installation copies the complete overlay and overwrites mapping JSON on repeat installs", (t) => {
    const destination = fs.mkdtempSync(path.join(os.tmpdir(), "contentful overlay "));
    t.after(() => fs.rmSync(destination, { recursive: true, force: true }));
    const unrelated = path.join(destination, "package.json");
    fs.writeFileSync(unrelated, '{"name":"consumer"}\n');
    const install = () =>
        execFileSync(
            process.execPath,
            [require.resolve("@go-task/cli/run-task.js"), "install:storefront", "--", destination],
            { cwd: root },
        );
    install();
    const mappings = "src/extensions/contentful/config/model-mappings.json";
    assert.ok(fs.existsSync(path.join(destination, mappings)));
    const installedFiles = files(source).map((relative) => ({
        relative,
        contents: fs.readFileSync(path.join(destination, relative)),
    }));
    const sourceFiles = files(source).map((relative) => ({
        relative,
        contents: fs.readFileSync(path.join(source, relative)),
    }));
    assert.deepEqual(installedFiles, sourceFiles);
    fs.writeFileSync(path.join(destination, mappings), "{}");
    install();
    assert.deepEqual(fs.readFileSync(path.join(destination, mappings)), fs.readFileSync(path.join(source, mappings)));
    const skill = path.join(destination, ".claude/skills/generate-contentful-mappings");
    assert.ok(fs.readFileSync(path.join(skill, "SKILL.md"), "utf8").includes("name: generate-contentful-mappings"));
    fs.mkdirSync(path.join(destination, "node_modules"));
    fs.symlinkSync(
        path.dirname(require.resolve("typescript/package.json")),
        path.join(destination, "node_modules/typescript"),
        "dir",
    );
    const output = execFileSync(
        process.execPath,
        [
            path.join(skill, "scripts/validate-mappings.cjs"),
            path.join(destination, mappings),
            "--storefront-root",
            destination,
        ],
        { cwd: destination, encoding: "utf8" },
    );
    assert.ok(output.includes("installed-storefront: parser accepted"));
    assert.equal(fs.readFileSync(unrelated, "utf8"), '{"name":"consumer"}\n');
});
