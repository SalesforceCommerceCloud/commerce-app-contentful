import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import vm = require("node:vm");
import { fixtureRequire } from "../../../helpers/environment.cjs";
interface EditorModules {
    entryPicker: typeof import("bm-cartridge/cartridge/experience/editors/contentful/entryPicker");
    assetDialog: typeof import("bm-cartridge/cartridge/experience/editors/contentful/assetDialog");
    videoDialog: typeof import("bm-cartridge/cartridge/experience/editors/contentful/videoDialog");
    assetPicker: typeof import("bm-cartridge/cartridge/experience/editors/contentful/assetPicker");
    videoPicker: typeof import("bm-cartridge/cartridge/experience/editors/contentful/videoPicker");
}
type EditorName = keyof EditorModules;
const { cartridgesRoot } = fixtureRequire("./helpers/package.cjs");
const localization = fixtureRequire("./helpers/localization.cjs");
const directory = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge/experience/editors/contentful");
class HashMap extends Map<string, unknown> {
    put(key: string, value: unknown) {
        this.set(key, value);
    }
}
function editor() {
    const configuration = new HashMap();
    const dependencies = new HashMap();
    const native = { configuration, dependencies } as unknown as dw.experience.CustomEditor;
    return { configuration, dependencies, native };
}
function load<Name extends EditorName>(name: Name, imports: Record<string, unknown>): EditorModules[Name] {
    const module = { exports: {} };
    const filename = path.join(directory, `${name}.js`);
    vm.runInNewContext(
        fs.readFileSync(filename, "utf8"),
        {
            module,
            require: (id: string) => {
                assert.ok(Object.hasOwn(imports, id), `Unexpected editor dependency ${id}`);
                return imports[id];
            },
        },
        { filename },
    );
    return module.exports as EditorModules[Name];
}
function initializer(name: EditorName, failure?: "url" | "dependency") {
    const output = editor();
    const dependency = { marker: "native-dialog" };
    const calls = {
        localizations: [] as dw.experience.CustomEditor[],
        inherited: [] as dw.experience.CustomEditor[],
        routes: [] as string[],
        dependencies: [] as { type: string; config: HashMap }[],
        logs: [] as unknown[][],
        generatedTokens: 0,
    };
    const api = load(name, {
        "int_contentful/cartridge/scripts/uiResources": localization.uiResources(),
        "../../../scripts/localization": {
            initialize: (input: dw.experience.CustomEditor) => calls.localizations.push(input),
        },
        "./assetDialog": { init: (input: dw.experience.CustomEditor) => calls.inherited.push(input) },
        "./videoDialog": { init: (input: dw.experience.CustomEditor) => calls.inherited.push(input) },
        "dw/web/URLUtils": {
            https: (route: string) => {
                calls.routes.push(route);
                if (failure === "url") {
                    throw new Error("private-native-exception");
                }
                return { toString: () => `https://bm.example/${route}` };
            },
        },
        "dw/web/CSRFProtection": {
            getTokenName: () => "csrf_name",
            generateToken: () => {
                calls.generatedTokens++;
                return "REST-session-token";
            },
        },
        "dw/util/HashMap": HashMap,
        "dw/experience/PageMgr": {
            getCustomEditor: (type: string, config: HashMap) => {
                calls.dependencies.push({ type, config });
                if (failure === "dependency") {
                    throw new Error("private-native-exception");
                }
                return dependency;
            },
        },
        "int_contentful/cartridge/scripts/diagnostics": {
            log: (...args: unknown[]) => calls.logs.push(args),
            errorType: () => "Error",
        },
    });
    return { ...output, dependency, calls, run: () => api.init(output.native) };
}
/** Explicit composition fixture: execute the real trigger, dialog and localization initializer together. */
function composed(media: "image" | "video") {
    const trigger = editor();
    const imports: Record<string, unknown> = {
        "int_contentful/cartridge/scripts/uiResources": localization.uiResources(),
        "../../../scripts/localization": localization.initializer(),
        "dw/web/URLUtils": { https: (route: string) => ({ toString: () => `https://bm.example/${route}` }) },
        "dw/web/CSRFProtection": { getTokenName: () => "csrf_name" },
        "dw/util/HashMap": HashMap,
        "int_contentful/cartridge/scripts/diagnostics": { log() {}, errorType: () => "Error" },
    };
    imports["./assetDialog"] = load("assetDialog", imports);
    imports["./videoDialog"] = load("videoDialog", imports);
    let dialog: ReturnType<typeof editor>;
    imports["dw/experience/PageMgr"] = {
        getCustomEditor: (type: string) => {
            const registered: Record<string, string> = {
                "contentful.assetDialog": "./assetDialog",
                "contentful.videoDialog": "./videoDialog",
            };
            assert.ok(Object.hasOwn(registered, type), `Unexpected native editor ${type}`);
            dialog = editor();
            const api = imports[registered[type]] as EditorModules["assetDialog"];
            api.init(dialog.native);
            return dialog.native;
        },
    };
    load(media === "video" ? "videoPicker" : "assetPicker", imports).init(trigger.native);
    return { trigger, dialog: dialog! };
}
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
export { initializer, composed, plain };
