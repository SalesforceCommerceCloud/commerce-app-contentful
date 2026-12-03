"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("lockfile resolves every dependency through the public npm registry over HTTPS", () => {
    const lockfile = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../package-lock.json"), "utf8"));
    const nonPublicPackages = Object.entries(lockfile.packages)
        .filter(([location]) => location !== "")
        // Bundled packages are downloaded inside their parent's validated tarball.
        .filter(([, entry]) => !entry.inBundle || entry.resolved !== undefined)
        .filter(([, entry]) => !/^https:\/\/registry\.npmjs\.org\//.test(entry.resolved))
        .map(([location]) => location);

    assert.deepEqual(nonPublicPackages, [], "Dependency downloads must resolve through https://registry.npmjs.org/");
});
