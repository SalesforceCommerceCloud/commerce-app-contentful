"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const { provider } = require("../helpers/contentful-cma.cjs");
const file = path.resolve(__dirname, "../../scripts/contentful-demo.cjs");
const nativeRequire = createRequire(file);
function cli({
    interactive = false,
    answers = [],
    fetch = async () => {
        throw new Error("Network forbidden");
    },
    args = [],
} = {}) {
    const logs = [],
        prompts = [];
    let closed = 0;
    const terminal = {
        setPrompt: (question) => prompts.push(question),
        prompt() {},
        close: () => closed++,
        [Symbol.asyncIterator]: () => ({
            next: async () => (answers.length ? { done: false, value: answers.shift() } : { done: true }),
        }),
    };
    const module = { exports: {} };
    const context = vm.createContext({
        module,
        Buffer,
        URL,
        AbortSignal,
        fetch,
        setTimeout,
        process: {
            argv: ["node", "demo", ...args],
            stdin: { isTTY: interactive },
            stdout: { isTTY: interactive },
            env: { CONTENTFUL_CMA_TOKEN: "private-management-token" },
        },
        console: { log: (value) => logs.push(value), error: (value) => logs.push(value) },
        require: (name) => (name === "node:readline" ? { createInterface: () => terminal } : nativeRequire(name)),
    });
    // Parse provider JSON in the same realm as the command, as native fetch does.
    vm.runInContext(
        `const providerFetch = fetch;
        fetch = async (...args) => {
            const response = await providerFetch(...args);
            return { ok: response.ok, status: response.status,
                json: async () => JSON.parse(JSON.stringify(await response.json())) };
        };`,
        context,
    );
    vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
    return { ...module.exports, logs, prompts, closed: () => closed };
}
const plan = () => ({
    locale: "en-US",
    sourcePageId: "demo",
    models: [],
    assets: [],
    entries: [{ id: "page", model: "page", fields: { title: "Demo" } }],
});

test("demo CLI plans locally, writes exclusive review output and uses default argv", async (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "contentful-demo-cli-"));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const output = path.join(directory, "plan.json");
    const h = cli({ args: ["--storefront", directory, "--locale", "en-US", "--output", output] });
    let inputs;
    await h.runDemo({
        command: "demo",
        blueprint: async (...values) => {
            inputs = values;
            return plan();
        },
    });
    assert.deepEqual(Array.from(inputs), [directory, "en-US"]);
    assert.equal(JSON.parse(fs.readFileSync(output, "utf8")).sourcePageId, "demo");
    assert.equal(JSON.parse(h.logs[0]).event, "contentful.demo.plan");
    await assert.rejects(() => h.runDemo({ command: "demo", blueprint: async () => plan() }), /EEXIST/);
    assert.equal(h.closed(), 0);
});

test("demo CLI prompts for a missing locale and closes the terminal after success", async () => {
    const h = cli({ interactive: true, answers: ["en-US"] });
    let built = false;
    await h.runDemo(
        {
            command: "demo",
            blueprint: async () => {
                built = true;
                return plan();
            },
        },
        ["--storefront", "/local"],
    );
    assert.equal(built, true);
    assert.equal(h.closed(), 1);
    assert.match(h.prompts[0], /Storefront locale/);
});

test("demo CLI closes the terminal without building when locale input is cancelled", async () => {
    const h = cli({ interactive: true, answers: [] });
    let built = false;
    await assert.rejects(
        () =>
            h.runDemo(
                {
                    command: "demo",
                    blueprint: async () => {
                        built = true;
                        return plan();
                    },
                },
                ["--storefront", "/local"],
            ),
        /cancelled before provisioning/,
    );
    assert.equal(built, false);
    assert.equal(h.closed(), 1);
    assert.match(h.prompts[0], /Storefront locale/);
});

test("demo CLI applies explicit targets, announces discovered default locale and prints safe progress", async () => {
    const p = provider();
    const h = cli({ interactive: true, fetch: p.fetch });
    await h.runDemo({ command: "demo", blueprint: async () => plan() }, [
        "--storefront",
        "/local",
        "--apply",
        "--space-id",
        "space",
        "--environment-id",
        "main",
    ]);
    assert.match(h.logs[0], /Using locale/);
    const events = h.logs.slice(1).map((value) => JSON.parse(value));
    assert.ok(events.some((event) => event.event === "contentful.demo.entry_created"));
    assert.equal(events.at(-1).event, "contentful.demo.verified");
    assert.equal(events.at(-1).environmentId, "release");
    assert.equal(JSON.stringify(h.logs).includes("private-management-token"), false);
    assert.equal(h.closed(), 0);
});
