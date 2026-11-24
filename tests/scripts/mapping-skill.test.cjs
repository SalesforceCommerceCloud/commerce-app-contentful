"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { mkdtempSync, writeFileSync, rmSync, cpSync, mkdirSync, symlinkSync } = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const {
    queryModels,
} = require("../../package/storefront-next/.claude/skills/generate-contentful-mappings/scripts/query-models.cjs");
const {
    validateMappings,
    main,
} = require("../../package/storefront-next/.claude/skills/generate-contentful-mappings/scripts/validate-mappings.cjs");

const config = { spaceId: "space", token: "private-token" };
const model = (id) => ({
    sys: { id },
    name: id,
    displayField: "heading",
    fields: [{ id: "heading", type: "Symbol", required: true }],
});
const page = (items, total, skip) => ({ ok: true, json: async () => ({ items, total, skip }) });

test("skill model discovery paginates and retains schema evidence without credentials", async () => {
    const calls = [];
    const result = await queryModels(config, {
        fetchImpl: async (url, options) => {
            calls.push({ url, options });
            return calls.length === 1 ? page([model("hero")], 2, 0) : page([model("banner")], 2, 1);
        },
    });
    assert.deepEqual(
        result.models.map((item) => item.id),
        ["hero", "banner"],
    );
    assert.equal(result.models[0].fields[0].required, true);
    assert.equal(result.environment, "master");
    assert.equal(new URL(calls[1].url).searchParams.get("skip"), "1");
    assert.equal(calls[0].options.headers.Authorization, "Bearer private-token");
    assert.equal(calls[0].options.redirect, "error");
    assert.ok(calls.every((call) => !call.url.includes(config.token)));
    assert.ok(!JSON.stringify(result).includes(config.token));
});

test("skill query selects management EU host and encodes identifiers", async () => {
    let request;
    await queryModels(
        { ...config, spaceId: "space/name", environment: "dev branch", api: "cma", region: "eu" },
        {
            fetchImpl: async (url) => {
                request = url;
                return page([], 0, 0);
            },
        },
    );
    assert.equal(new URL(request).host, "api.eu.contentful.com");
    assert.ok(request.includes("/space%2Fname/environments/dev%20branch/"));
    await assert.rejects(queryModels({ ...config, region: "arbitrary.host" }), /region us\/eu/);
});

test("skill query retries rate limits but stops on authorization failures", async () => {
    let calls = 0;
    const delays = [];
    await queryModels(config, {
        fetchImpl: async () =>
            ++calls === 1
                ? { ok: false, status: 429, headers: new Headers({ "X-Contentful-RateLimit-Reset": "1" }) }
                : page([], 0, 0),
        sleep: async (ms) => delays.push(ms),
    });
    assert.equal(calls, 2);
    assert.deepEqual(delays, [1000]);
    calls = 0;
    await assert.rejects(
        queryModels(config, {
            fetchImpl: async () => {
                calls++;
                return { ok: false, status: 401 };
            },
        }),
        /HTTP 401/,
    );
    assert.equal(calls, 1);
});

test("skill query bounds retries and suppresses raw network exceptions", async () => {
    let calls = 0;
    await assert.rejects(
        queryModels(config, {
            fetchImpl: async () => {
                calls++;
                throw new Error(config.token);
            },
            sleep: async () => {},
        }),
        (error) => !error.message.includes(config.token) && error.message.includes("request failed"),
    );
    assert.equal(calls, 3);
});

test("skill query rejects incomplete and changing inventories rather than returning partial results", async () => {
    await assert.rejects(queryModels(config, { fetchImpl: async () => page([], 1, 0) }), /Incomplete/);
    let calls = 0;
    await assert.rejects(
        queryModels(config, {
            fetchImpl: async () => (++calls === 1 ? page([model("hero")], 2, 0) : page([model("banner")], 3, 1)),
        }),
        /changed/,
    );
    calls = 0;
    await assert.rejects(
        queryModels(config, {
            fetchImpl: async () => (++calls === 1 ? page([model("hero")], 2, 0) : page([model("hero")], 2, 1)),
        }),
        /duplicate/,
    );
});

test("installed skill validation checks structure without model count or size limits", () => {
    const temp = mkdtempSync(path.join(os.tmpdir(), "contentful-skill-"));
    const file = path.join(temp, "mappings.json");
    try {
        const valid = {
            promotion: {
                renderer: "Contentful.featurePanel",
                fields: { heading: "title" },
                regions: { cta: "references" },
            },
        };
        writeFileSync(file, JSON.stringify(valid));
        assert.equal(
            validateMappings(file, { storefrontRoot: path.resolve(__dirname, "../../package/storefront-next") }).models,
            1,
        );
        writeFileSync(file, JSON.stringify({ promotion: { ...valid.promotion, fields: { onClick: "title" } } }));
        assert.throws(
            () => validateMappings(file, { storefrontRoot: path.resolve(__dirname, "../../package/storefront-next") }),
            /reserved/,
        );
        writeFileSync(file, JSON.stringify({ ...valid, secondary: valid.promotion }));
        assert.equal(
            validateMappings(file, { storefrontRoot: path.resolve(__dirname, "../../package/storefront-next") }).models,
            2,
        );
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
});

test("copied skill validates against its storefront parser without a CAP checkout", () => {
    const temp = mkdtempSync(path.join(os.tmpdir(), "contentful-portable-"));
    try {
        const copied = path.join(temp, "skill");
        cpSync(
            path.resolve(__dirname, "../../package/storefront-next/.claude/skills/generate-contentful-mappings"),
            copied,
            { recursive: true },
        );
        const lib = path.join(temp, "src/extensions/contentful/lib");
        mkdirSync(lib, { recursive: true });
        cpSync(
            path.resolve(__dirname, "../../package/storefront-next/src/extensions/contentful/lib/mappings.ts"),
            path.join(lib, "mappings.ts"),
        );
        mkdirSync(path.join(temp, "node_modules"));
        symlinkSync(
            path.dirname(require.resolve("typescript/package.json")),
            path.join(temp, "node_modules/typescript"),
            "dir",
        );
        writeFileSync(path.join(temp, "package.json"), "{}");
        const file = path.join(temp, "mappings.json");
        writeFileSync(file, JSON.stringify({ promo: { renderer: "Contentful.featurePanel" } }));
        const output = execFileSync(
            process.execPath,
            [path.join(copied, "scripts/validate-mappings.cjs"), file, "--storefront-root", temp],
            { cwd: temp, encoding: "utf8" },
        );
        assert.ok(output.includes("installed-storefront: parser accepted 1"));
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
});

test("installed parser is authoritative and unavailable parsers fail clearly", () => {
    const temp = mkdtempSync(path.join(os.tmpdir(), "contentful-installed-"));
    try {
        const file = path.join(temp, "mappings.json");
        writeFileSync(file, JSON.stringify({ promo: { renderer: "Contentful.featurePanel" } }));
        writeFileSync(path.join(temp, "package.json"), "{}");
        writeFileSync(
            path.join(temp, "parser.cjs"),
            'exports.parseMappings = () => { throw new Error("Target parser rejects this contract"); };',
        );
        assert.throws(
            () => validateMappings(file, { storefrontRoot: temp, parserFile: "parser.cjs" }),
            /Target parser rejects/,
        );
        assert.throws(() => validateMappings(file, { storefrontRoot: temp }), /Installed parser not found/);
        assert.throws(() => validateMappings(file, {}), /Supply --storefront-root/);
        assert.throws(() => main([file, "--bundled"]), /Usage:/);
        const lib = path.join(temp, "src/extensions/contentful/lib");
        mkdirSync(lib, { recursive: true });
        writeFileSync(path.join(lib, "mappings.ts"), "export const parseMappings = () => ({});");
        assert.throws(
            () => validateMappings(file, { storefrontRoot: temp }),
            /Install the storefront TypeScript dependency/,
        );
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
});

test("skill executes the installed TypeScript parser using storefront dependencies", () => {
    const temp = mkdtempSync(path.join(os.tmpdir(), "contentful-ts-parser-"));
    try {
        const lib = path.join(temp, "src/extensions/contentful/lib");
        mkdirSync(lib, { recursive: true });
        mkdirSync(path.join(temp, "node_modules"));
        symlinkSync(
            path.dirname(require.resolve("typescript/package.json")),
            path.join(temp, "node_modules/typescript"),
            "dir",
        );
        cpSync(
            path.resolve(__dirname, "../../package/storefront-next/src/extensions/contentful/lib/mappings.ts"),
            path.join(lib, "mappings.ts"),
        );
        writeFileSync(path.join(temp, "package.json"), "{}");
        const file = path.join(temp, "mappings.json");
        writeFileSync(
            file,
            JSON.stringify({ promo: { renderer: "Contentful.featurePanel", fields: { heading: "title" } } }),
        );
        const summary = validateMappings(file, { storefrontRoot: temp });
        assert.equal(summary.mode, "installed-storefront");
        assert.equal(summary.models, 1);
        assert.equal(summary.parserPath, path.join(lib, "mappings.ts"));
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
});

for (const [caseName, api] of [
    ['"cda"', "cda"],
    ['"cma"', "cma"],
]) {
    test(`model discovery supports custom CDA and CMA hosts without a domain allowlist: ${caseName}`, async () => {
        {
            let request;
            let authorization;
            const result = await queryModels(
                { ...config, api, host: " models.example.test " },
                {
                    fetchImpl: async (url, options) => {
                        request = new URL(url);
                        authorization = options.headers.Authorization;
                        return page([], 0, 0);
                    },
                },
            );
            assert.equal(authorization, "Bearer private-token");
            assert.equal(request.hostname, "models.example.test");
            assert.equal(result.host, "models.example.test");
            assert.doesNotMatch(JSON.stringify(result), /private-token/);
        }
    });
}
