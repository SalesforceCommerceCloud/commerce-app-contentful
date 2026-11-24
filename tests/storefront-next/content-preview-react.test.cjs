"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const test = require("node:test");
const ts = require("typescript");
const React = require("react");
const { renderToString } = require("react-dom/server");
const { JSDOM } = require("jsdom");
const { ContentfulLivePreview: sdk } = require("@contentful/live-preview");
const root = path.resolve(__dirname, "../../package/storefront-next/src");
const locale = "fr-FR";
const source = {
    entryId: "article",
    fields: {
        heading: { entryId: "article", fieldId: "title" },
        image: { assetId: "photo", fieldId: "file" },
    },
};
const nestedSource = { entryId: "child", fields: { heading: { entryId: "child", fieldId: "name" } } };

// Run our real TSX with the installed React and SDK. Only storefront plumbing is mocked.
function modules({ onRevalidate = async () => {}, timers = {}, runtimeGate } = {}) {
    const cache = new Map();
    const events = [];
    const imports = [];
    function load(relative) {
        const filename = path.resolve(root, relative);
        if (cache.has(filename)) {
            return cache.get(filename);
        }
        const exports = {};
        cache.set(filename, exports);
        const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
            compilerOptions: {
                target: ts.ScriptTarget.ES2022,
                module: ts.ModuleKind.CommonJS,
                esModuleInterop: false,
                ignoreDeprecations: "6.0",
                jsx: ts.JsxEmit.ReactJSX,
            },
        }).outputText;
        vm.runInNewContext(
            code,
            {
                exports,
                module: { exports },
                setTimeout,
                clearTimeout,
                ...timers,
                get window() {
                    return globalThis.window;
                },
                require(id) {
                    imports.push(id);
                    if (id === "@/lib/logger") {
                        return {
                            createLogger: () => ({
                                debug: (name) => events.push(name),
                                warn: (name) => events.push(name),
                            }),
                        };
                    }
                    if (id === "./preview-runtime" && runtimeGate) {
                        return runtimeGate;
                    }
                    if (id === "react-router") {
                        return { useRevalidator: () => ({ revalidate: onRevalidate }) };
                    }
                    if (id.startsWith("@/")) {
                        return load(resolve(id.slice(2)));
                    }
                    if (id.startsWith(".")) {
                        return load(resolve(path.relative(root, path.resolve(path.dirname(filename), id))));
                    }
                    return require(id);
                },
            },
            { filename },
        );
        return exports;
    }
    function resolve(relative) {
        for (const suffix of ["", ".tsx", ".ts", "/index.tsx"]) {
            const candidate = relative + suffix;
            if (fs.existsSync(path.resolve(root, candidate)) && fs.statSync(path.resolve(root, candidate)).isFile()) {
                return candidate;
            }
        }
        throw new Error(`Unknown module ${relative}`);
    }
    return { load, imports, events };
}

function tree(
    api,
    inspector = true,
    runtime = { file: "components/content-preview-provider/preview-runtime.tsx", exportName: "default" },
) {
    const Runtime = api.load(runtime.file)[runtime.exportName];
    const hooks = api.load("extensions/contentful/lib/content-preview.tsx");
    function Fields({ component, testId }) {
        const tags = hooks.useContentfulInspector(component);
        return React.createElement(
            React.Fragment,
            null,
            React.createElement("h2", { ...tags("heading"), "data-test": testId }, "Title"),
            React.createElement("img", { ...tags("image"), alt: "", "data-test": "asset" }),
            React.createElement("span", { ...tags("missing"), "data-test": "default" }, "Default"),
        );
    }
    return React.createElement(
        Runtime,
        { preview: { enabled: true, locale }, inspector, targetOrigin: "https://app.contentful.com" },
        React.createElement(
            hooks.ContentfulSourceContext.Provider,
            { value: source },
            React.createElement(Fields, { testId: "root" }),
            React.createElement(Fields, { testId: "child", component: { contentfulSource: nestedSource } }),
        ),
    );
}

function installDom(html = "") {
    const dom = new JSDOM(`<div id="root">${html}</div>`, {
        url: "https://store.test/preview",
        pretendToBeVisual: true,
    });
    // Simulate the Contentful iframe; the real SDK init is spied in DOM tests.
    Object.defineProperty(dom.window, "parent", { value: {}, configurable: true });
    const originals = new Map();
    for (const [name, value] of Object.entries({
        window: dom.window,
        document: dom.window.document,
        navigator: dom.window.navigator,
        IS_REACT_ACT_ENVIRONMENT: true,
    })) {
        originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
        Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }
    return {
        dom,
        container: dom.window.document.getElementById("root"),
        cleanup() {
            for (const [name, descriptor] of originals) {
                if (descriptor) {
                    Object.defineProperty(globalThis, name, descriptor);
                } else {
                    delete globalThis[name];
                }
            }
            dom.window.close();
        },
    };
}

function captureSdk() {
    const originalInit = sdk.init;
    const originalSubscribe = sdk.subscribe;
    const inspectorEnabled = sdk.inspectorModeEnabled;
    const sequence = [];
    const callbacks = [];
    let removals = 0;
    sdk.init = (options) => {
        sequence.push({ type: "init", options });
        sdk.inspectorModeEnabled = options.enableInspectorMode;
        return Promise.resolve(null);
    };
    sdk.subscribe = (event, options) => {
        sequence.push({ type: "subscribe", event, options });
        callbacks.push(options.callback);
        return () => {
            removals++;
        };
    };
    return {
        sequence,
        callbacks,
        get removals() {
            return removals;
        },
        restore() {
            sdk.init = originalInit;
            sdk.subscribe = originalSubscribe;
            sdk.inspectorModeEnabled = inspectorEnabled;
        },
    };
}

test("native SDK React provider safely SSRs mapped entry, nested entry and asset inspector tags", () => {
    const previous = sdk.inspectorModeEnabled;
    sdk.inspectorModeEnabled = true;
    try {
        const html = renderToString(tree(modules()));
        const document = new JSDOM(html).window.document;
        const rootHeading = document.querySelector('[data-test="root"]');
        assert.equal(rootHeading.getAttribute("data-contentful-entry-id"), "article");
        assert.equal(rootHeading.getAttribute("data-contentful-field-id"), "title");
        assert.equal(rootHeading.getAttribute("data-contentful-locale"), locale);
        assert.equal(document.querySelector('[data-test="child"]').getAttribute("data-contentful-entry-id"), "child");
        assert.equal(document.querySelector('[data-test="child"]').getAttribute("data-contentful-field-id"), "name");
        assert.equal(document.querySelector('[data-test="asset"]').getAttribute("data-contentful-asset-id"), "photo");
        assert.equal(document.querySelector('[data-test="asset"]').getAttribute("data-contentful-field-id"), "file");
        assert.equal(document.querySelector('[data-test="default"]').hasAttribute("data-contentful-field-id"), false);
    } finally {
        sdk.inspectorModeEnabled = previous;
    }
});

test("native SDK inspector opt-out produces no field attributes, and shopper wrapper does not load preview runtime", () => {
    assert.equal(renderToString(tree(modules(), false)).includes("data-contentful-"), false);
    const api = modules();
    const { ContentPreviewProvider } = api.load("components/content-preview-provider/index.tsx");
    assert.equal(
        renderToString(
            React.createElement(
                ContentPreviewProvider,
                { preview: { enabled: false, locale } },
                React.createElement("p", null, "Published"),
            ),
        ),
        "<p>Published</p>",
    );
    assert.equal(
        api.imports.some((id) => id.includes("preview-runtime") || id.startsWith("@contentful/live-preview")),
        false,
    );
    assert.deepEqual(api.events, []);
});

test("preview wrapper forwards a configured custom editor origin to its lazy SDK runtime", () => {
    const api = modules();
    const { ContentPreviewProvider } = api.load("components/content-preview-provider/index.tsx");
    const rendered = ContentPreviewProvider({
        preview: { enabled: true, locale },
        targetOrigin: "https://editor.example.test",
        children: React.createElement("p", null, "Preview"),
    });
    const runtime = rendered.props.children.props.children;
    assert.equal(runtime.props.targetOrigin, "https://editor.example.test");
    assert.deepEqual(api.events, []);
});

test("SDK provider initializes before save subscription; saves debounce, pending timers and subscription clean up on remount", async () => {
    const browser = installDom();
    const captured = captureSdk();
    let pending;
    let refreshes = 0;
    const api = modules({
        onRevalidate: async () => {
            refreshes++;
        },
        timers: {
            setTimeout: (callback) => {
                pending = callback;
                return 1;
            },
            clearTimeout: () => {
                pending = undefined;
            },
        },
    });
    const { createRoot } = require("react-dom/client");
    let root;
    try {
        root = createRoot(browser.container);
        await React.act(async () => {
            root.render(tree(api));
        });
        const initIndex = captured.sequence.findIndex((event) => event.type === "init");
        const subscribeIndex = captured.sequence.findIndex((event) => event.type === "subscribe");
        assert.ok(initIndex >= 0 && subscribeIndex > initIndex);
        assert.equal(captured.sequence[initIndex].options.enableLiveUpdates, true);
        assert.equal(captured.sequence[initIndex].options.enableInspectorMode, true);
        assert.equal(captured.sequence[subscribeIndex].event, "save");
        assert.equal(captured.sequence[subscribeIndex].options.data, undefined);
        captured.callbacks[0]();
        captured.callbacks[0]();
        assert.equal(refreshes, 0);
        await React.act(async () => {
            pending();
        });
        assert.equal(refreshes, 1);
        captured.callbacks[0]();
        await React.act(async () => {
            root.unmount();
        });
        root = undefined;
        assert.equal(pending, undefined);
        assert.equal(captured.removals, 1);
        captured.callbacks[0]();
        assert.equal(pending, undefined);
        root = createRoot(browser.container);
        await React.act(async () => {
            root.render(tree(api));
        });
        assert.equal(captured.callbacks.length, 2);
        captured.callbacks[1]();
        await React.act(async () => {
            pending();
        });
        assert.equal(refreshes, 2);
    } finally {
        if (root) {
            await React.act(async () => {
                root.unmount();
            });
        }
        captured.restore();
        browser.cleanup();
    }
});

test("preview renderer hydrates SDK-generated inspector attributes without recoverable errors", async () => {
    const api = modules();
    const previous = sdk.inspectorModeEnabled;
    sdk.inspectorModeEnabled = true;
    const html = renderToString(tree(api));
    const browser = installDom(html);
    const beforeHydration = browser.container.innerHTML;
    const captured = captureSdk();
    const errors = [];
    const { hydrateRoot } = require("react-dom/client");
    let root;
    try {
        await React.act(async () => {
            root = hydrateRoot(browser.container, tree(api), {
                onRecoverableError: (error) => errors.push(error.message),
            });
        });
        assert.deepEqual(errors, []);
        assert.equal(browser.container.innerHTML, beforeHydration);
    } finally {
        if (root) {
            await React.act(async () => {
                root.unmount();
            });
        }
        captured.restore();
        sdk.inspectorModeEnabled = previous;
        browser.cleanup();
    }
});

test("public lazy provider keeps content visible while loading, then provides inspector context without duplicating subscriptions", async () => {
    const browser = installDom();
    const captured = captureSdk();
    let releaseRuntime;
    const runtimeGate = new Promise((resolve) => {
        releaseRuntime = resolve;
    });
    const api = modules({ runtimeGate });
    const { createRoot } = require("react-dom/client");
    let root;
    try {
        root = createRoot(browser.container);
        await React.act(async () => {
            root.render(
                tree(api, true, {
                    file: "components/content-preview-provider/index.tsx",
                    exportName: "ContentPreviewProvider",
                }),
            );
        });
        assert.equal(browser.container.querySelector('[data-test="root"]').textContent, "Title");
        assert.equal(browser.container.querySelector("[data-contentful-entry-id]"), null);
        assert.equal(captured.sequence.length, 0);
        await React.act(async () => {
            releaseRuntime(api.load("components/content-preview-provider/preview-runtime.tsx"));
        });
        assert.equal(
            browser.container.querySelector('[data-test="root"]').getAttribute("data-contentful-entry-id"),
            "article",
        );
        assert.equal(
            browser.container.querySelector('[data-test="child"]').getAttribute("data-contentful-entry-id"),
            "child",
        );
        assert.equal(captured.callbacks.length, 1);
        await React.act(async () => {
            root.render(
                tree(api, true, {
                    file: "components/content-preview-provider/index.tsx",
                    exportName: "ContentPreviewProvider",
                }),
            );
        });
        assert.equal(captured.callbacks.length, 1);
        await React.act(async () => {
            root.unmount();
        });
        root = undefined;
        assert.equal(captured.removals, 1);
    } finally {
        if (root) {
            await React.act(async () => {
                root.unmount();
            });
        }
        captured.restore();
        browser.cleanup();
    }
});

test("public preview error boundary preserves content when native SDK initialization fails and logs only the diagnostic category", async () => {
    const browser = installDom();
    const captured = captureSdk();
    const api = modules();
    const { createRoot } = require("react-dom/client");
    const caught = [];
    let root;
    try {
        sdk.init = () => {
            throw new Error("Private upstream detail");
        };
        root = createRoot(browser.container, { onCaughtError: (error) => caught.push(error.message) });
        await React.act(async () => {
            root.render(
                tree(api, true, {
                    file: "components/content-preview-provider/index.tsx",
                    exportName: "ContentPreviewProvider",
                }),
            );
        });
        assert.ok(caught.length > 0);
        assert.equal(browser.container.querySelector('[data-test="root"]').textContent, "Title");
        assert.equal(browser.container.querySelector("[data-contentful-entry-id]"), null);
        assert.equal(captured.callbacks.length, 0);
        assert.deepEqual(api.events, ["contentful.preview.sdk_failed"]);
        assert.equal(JSON.stringify(api.events).includes("Private upstream detail"), false);
    } finally {
        if (root) {
            await React.act(async () => {
                root.unmount();
            });
        }
        captured.restore();
        browser.cleanup();
    }
});
