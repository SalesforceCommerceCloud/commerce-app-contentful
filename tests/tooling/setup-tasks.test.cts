import { testRoot, fixtureRequire } from "../helpers/environment.cjs";
import { test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import { XMLParser } from "fast-xml-parser";
interface SetupTask {
    taskKey: string;
    name: string;
    description: string;
    taskNumber: string;
    link: string;
}
interface MenuAction {
    "@id": string;
    "@menupath": string;
    exec: { "@pipeline": string; "@node": string };
}

const { packageRoot } = fixtureRequire("./helpers/package.cjs");
const source = path.resolve(testRoot, "../package/app-configuration");
const tasks: SetupTask[] = JSON.parse(fs.readFileSync(path.join(source, "tasksList.json"), "utf8"));
const canonical = JSON.parse(fs.readFileSync(path.join(source, "translations/en-US.json"), "utf8"));
test("canonical English setup labels track tasksList.json", () => {
    assert.deepEqual(canonical, {
        tasks: Object.fromEntries(tasks.map(({ taskKey, name, description }) => [taskKey, { name, description }])),
    });
});
for (const filename of fs.readdirSync(path.join(source, "translations"))) {
    const relative = path.join("translations", filename);
    test(`${filename} preserves the canonical setup task keys`, () => {
        const localized = JSON.parse(fs.readFileSync(path.join(source, relative), "utf8"));
        assert.deepEqual(Object.keys(localized.tasks).sort(), Object.keys(canonical.tasks).sort());
    });
    test(`${filename} is copied into the distributable CAP`, () => {
        assert.equal(
            fs.readFileSync(path.join(packageRoot, "app-configuration", relative), "utf8"),
            fs.readFileSync(path.join(source, relative), "utf8"),
        );
    });
}
const packagedTasks: SetupTask[] = JSON.parse(
    fs.readFileSync(path.join(packageRoot, "app-configuration/tasksList.json"), "utf8"),
);
const descriptor = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" }).parse(
    fs.readFileSync(
        path.join(packageRoot, "cartridges/bm_cartridges/bm_contentful/cartridge/bm_extensions.xml"),
        "utf8",
    ),
);
const actions = new Map<string, MenuAction>(
    descriptor.extensions.menuaction.map((action: MenuAction) => [action["@id"], action] as const),
);
const linked = packagedTasks
    .map((task) => ({ task, url: new URL(task.link, "https://bm.example") }))
    .filter(({ url }) => url.searchParams.get("SelectedMenuItem")?.startsWith("contentful-"));
for (const { task, url } of linked) {
    const action = actions.get(url.searchParams.get("SelectedMenuItem")!);
    test(`${task.taskKey} references a registered BM action`, () => assert.ok(action));
    test(`${task.taskKey} targets the registered pipeline branch`, () =>
        assert.ok(url.pathname.endsWith(`/${action!.exec["@pipeline"]}-${action!.exec["@node"]}`)));
    test(`${task.taskKey} uses the registered menu parent`, () =>
        assert.equal(url.searchParams.get("CurrentMenuItemId"), action!["@menupath"]));
}
test("CAP setup tasks contain the expected Contentful BM link", () => assert.equal(linked.length, 1));
test("CAP setup task keys are unique", () =>
    assert.equal(new Set(packagedTasks.map((task) => task.taskKey)).size, packagedTasks.length));
test("CAP setup task numbers are contiguous", () =>
    assert.deepEqual(
        packagedTasks.map((task) => Number(task.taskNumber)),
        packagedTasks.map((_, index) => index + 1),
    ));
