import {
    mockFetch,
    MockXMLHttpRequest,
    type EditorWindow,
    type EditorEvent,
    type ProviderResult,
    type ServiceCall,
    type ServiceCallbacks,
} from "../../../helpers/scenarios.cjs";
import { fixtureRequire } from "../../../helpers/environment.cjs";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import vm = require("node:vm");
import { JSDOM } from "jsdom";
import { XMLParser } from "fast-xml-parser";
interface ModuleFiles {
    "site_cartridges/int_contentful/cartridge/scripts/services/cdaService.js": typeof import("site-cartridge/services/cdaService");
    "bm_cartridges/bm_contentful/cartridge/scripts/site.js": typeof import("cartridge/site");
    "bm_cartridges/bm_contentful/cartridge/scripts/picker.js": typeof import("cartridge/picker");
    "bm_cartridges/bm_contentful/cartridge/experience/editors/contentful/entryPicker.js": typeof import("bm-cartridge/cartridge/experience/editors/contentful/entryPicker");
}

interface EntrySummary {
    id: string;
    label: string;
    contentType: string;
}

interface EndpointData {
    items?: EntrySummary[];
    hasMore?: boolean;
    nextOffset?: number | null;
    contentTypeNames?: Record<string, string>;
    name?: string;
    token?: string;
    error?: string;
}

interface EndpointResponse {
    status?: number;
    headers: Record<string, string>;
    body: string;
    expires?: number | null;
    adapterExecuted: boolean;
    data: EndpointData | null;
}

interface BrowserRequest {
    url: string;
    options: {
        method: string;
        body: string | URLSearchParams | undefined;
        headers: Record<string, string>;
        transport: string;
    };
    parameters: Record<string, string>;
    xhr: HostXHRShape;
}

interface HostXHRShape {
    abort(): void;
    aborted: boolean;
}

interface BrowserReply {
    ok: boolean;
    status: number;
    headers: { get(name: string): string | null };
    url?: string;
    json(): Promise<unknown>;
}

type BrowserFetcher = (request: BrowserRequest) => BrowserReply | Promise<BrowserReply>;

const { parameters: httpParameters } = fixtureRequire("./helpers/http-parameters.cjs");

const localization = fixtureRequire("./helpers/localization.cjs");

const { cartridgesRoot: root } = fixtureRequire("./helpers/package.cjs");

const bm = "bm_cartridges/bm_contentful/cartridge/";

const sitePath = "site_cartridges/int_contentful/cartridge/";

const source = (name: string) => fs.readFileSync(path.join(root, name), "utf8");

const json = (value: unknown) => JSON.parse(JSON.stringify(value));

const entry = (id: string, type = "featurePanel", title: unknown = id) => ({
    sys: { id, contentType: { sys: { id: type } } },
    fields: { title, heading: title, privateBody: "private content" },
});

const result = (items: unknown[] = [], total = items.length) => ({
    ok: true,
    object: { items, total },
});

const summary = (id: string, label = id, contentType = "featurePanel") => ({
    id,
    label,
    contentType,
});

const page = (items: unknown[] = [], nextOffset: number | null = null) => ({
    items,
    hasMore: nextOffset !== null,
    nextOffset,
    contentTypeNames: {},
});

function server(
    responder: (url: URL, callNumber: number) => ProviderResult = () => result(),
    metadataResponder: (url: URL, callNumber: number) => ProviderResult = (url: URL) =>
        result(
            (url.searchParams.get("sys.id[in]") || "")
                .split(",")
                .filter(Boolean)
                .map((id: string) => ({ sys: { id }, displayField: "heading" })),
        ),
) {
    const calls: ServiceCall[] = [],
        metadataCalls: ServiceCall[] = [],
        logs: unknown[][] = [],
        serviceIDs: unknown[] = [],
        tokenContexts: boolean[] = [],
        completions: { action: string; result: string; stops: boolean }[] = [];
    const preferences: Record<string, string> = {
        contentfulSpaceId: "space",
        contentfulCdaToken: "delivery-secret",
        contentfulPreviewToken: "preview-secret",
    };
    const selectedSite = {
        getID: () => "merchant",
        getPreferences: () => ({ getCustom: () => preferences }),
    };
    let currentSite: { getID(): string } = selectedSite,
        request: dw.system.Request | undefined,
        csrfValid = true;
    const imports: Record<string, unknown> = {
        "./credentials": {
            id: () => "contentful.merchant.delivery",
            get: () => ({ getPassword: () => preferences.contentfulCdaToken }),
        },
        "int_contentful/cartridge/scripts/uiResources": localization.uiResources(),
        "../../../scripts/localization": localization.initializer(),
        "dw/system/Site": {
            getCurrent: () => currentSite,
            getAllSites: () => ({ toArray: () => [selectedSite] }),
        },
        "dw/web/URLUtils": {
            https: (route: string) => ({
                toString: () => `https://bm.example/${route}`,
            }),
        },
        "dw/web/CSRFProtection": {
            getTokenName: () => "csrf_token",
            generateToken: () => {
                tokenContexts.push(Boolean(request));
                return "bm-session-csrf";
            },
            validateRequest: () =>
                csrfValid && request!.httpParameterMap.get("csrf_token")?.stringValue === "bm-session-csrf",
        },
        "../diagnostics": {
            log: (...args: unknown[]) => logs.push(args),
            errorType: () => "Error",
        },
        "dw/svc/LocalServiceRegistry": {
            createService(id: unknown, callbacks: ServiceCallbacks) {
                serviceIDs.push(id);
                return {
                    setCredentialID() {},
                    call(config: unknown) {
                        const call: ServiceCall = {
                            url: new URL("https://placeholder.invalid"),
                            method: "",
                            headers: {},
                        };
                        callbacks.createRequest(
                            {
                                setURL: (url: string | URL) => {
                                    call.url = new URL(url);
                                },
                                setRequestMethod: (method: string) => {
                                    call.method = method;
                                },
                                setAuthentication() {},
                                addHeader: (name: string, value: string) => {
                                    call.headers[name] = value;
                                },
                            },
                            config,
                        );
                        if (call.url.pathname.endsWith("/content_types")) {
                            metadataCalls.push(call);
                            return metadataResponder(call.url, metadataCalls.length);
                        }
                        calls.push(call);
                        const outcome = responder(call.url, calls.length);
                        const object = outcome.object as { items?: { sys: { id: string } }[] } | undefined;
                        const id = call.url.searchParams.get("sys.id");
                        // Model Contentful's exact filter; the application trusts this provider contract.
                        if (id && outcome.ok && Array.isArray(object?.items)) {
                            return {
                                ...outcome,
                                object: {
                                    ...object,
                                    items: object.items.filter((item) => item.sys.id === id),
                                },
                            };
                        }
                        return outcome;
                    },
                };
            },
        },
    };
    function load<K extends keyof ModuleFiles>(name: K): ModuleFiles[K] {
        const module = { exports: {} as Record<string, unknown> };
        vm.runInNewContext(
            source(name),
            {
                module,
                exports: module.exports,
                require: (id: string) => {
                    assert.ok(id in imports, `Unexpected import: ${id}`);
                    return imports[id];
                },
            },
            { filename: name },
        );
        return module.exports as ModuleFiles[K];
    }
    imports["int_contentful/cartridge/scripts/services/cdaService"] = load(`${sitePath}scripts/services/cdaService.js`);
    imports["int_contentful/cartridge/scripts/diagnostics"] = imports["../diagnostics"];
    imports["./site"] = load(`${bm}scripts/site.js`);
    const endpoint = load(`${bm}scripts/picker.js`);
    imports["bm_contentful/cartridge/scripts/picker"] = endpoint;
    const config: Record<string, unknown> = {};
    load(`${bm}experience/editors/contentful/entryPicker.js`).init({
        configuration: {
            put: (key: string, value: unknown) => {
                config[key] = json(value);
            },
        },
    } as unknown as dw.experience.CustomEditor);
    return {
        calls,
        metadataCalls,
        logs,
        preferences,
        serviceIDs,
        tokenContexts,
        completions,
        config,
        setSite: (site: { getID(): string }) => {
            currentSite = site;
        },
        setCsrf: (valid: boolean) => {
            csrfValid = valid;
        },
        request(
            parameters = {},
            method = "POST",
            action = "Search",
            headers: Record<string, string> = {
                "x-requested-with": "XMLHttpRequest",
            },
        ): EndpointResponse {
            request = {
                httpMethod: method,
                httpHeaders: { get: (key: string | number) => headers[key] },
                httpParameterMap: httpParameters(parameters),
            } as unknown as dw.system.Request;
            // Model rejection of a token from another session before the app's
            // adapter runs; its validateRequest() check remains a separate boundary.
            const suppliedToken = request.httpParameterMap.get("csrf_token").stringValue;
            if (suppliedToken && suppliedToken !== "bm-session-csrf") {
                return {
                    status: 403,
                    headers: { "content-type": "text/html" },
                    body: "BM rejected the CSRF token",
                    data: null,
                    adapterExecuted: false,
                };
            }
            const output: EndpointResponse = {
                headers: {},
                body: "",
                expires: null,
                adapterExecuted: true,
                data: null,
            };
            const response = {
                setContentType: (value: string) => {
                    output.headers["content-type"] = value;
                },
                setHttpHeader: (key: string, value: string) => {
                    // This fixture permits only the public header used by the
                    // endpoint. Cache-Control must be managed through setExpires.
                    assert.equal(key, "Allow", `Header ${key} is not allowed in this endpoint fixture`);
                    output.headers[key] = value;
                },
                setExpires: (value: number) => {
                    output.expires = value;
                },
                setStatus: (value: number) => {
                    output.status = value;
                },
                getWriter: () => ({
                    print: (value: string) => {
                        output.body += value;
                    },
                }),
            };
            // Execute the actual standalone adapter without CommonJS globals.
            const context = {
                request,
                response,
                PIPELET_NEXT: "next",
                require: (id: string | number) => imports[id],
            };
            vm.runInNewContext(source(`${bm}scripts/contentful/Picker${action}.js`), context);
            const result = (context as typeof context & { execute(): string }).execute();
            // Model the servlet completion contract too, not just the Script
            // adapter: writing JSON does not make an end-node a valid HTTP response.
            const pipeline = new XMLParser({
                ignoreAttributes: false,
                attributeNamePrefix: "@",
            }).parse(source(`${bm}pipelines/ContentfulPicker.xml`)).pipeline;
            const branch = pipeline.branch.find((branch: { [x: string]: string }) => branch["@basename"] === action);
            completions.push({
                action,
                result,
                stops: Boolean(branch && Object.hasOwn(branch.segment.node.at(-1), "stop-node")),
            });
            return { ...output, data: JSON.parse(output.body) };
        },
    };
}

const csrf = { csrf_token: "bm-session-csrf" };

function browser(
    fetcher: BrowserFetcher,
    {
        prepared = false,
        transport = undefined as
            | undefined
            | {
                  request(parameters: Record<string, string>, signal?: AbortSignal): Promise<unknown>;
              },
        popover = false,
        referrer = "https://bm.example/ViewLdsBusinessManagerScreen-PageDesigner?csrf_token=bm-session-csrf",
        documentUrl = "https://bm.example/editor",
        sessionFetcher = undefined as undefined | (() => BrowserReply | Promise<BrowserReply>),
        hostToken = "bm-session-csrf",
    } = {},
) {
    const dom = new JSDOM("<!doctype html><body></body>", {
        url: documentUrl,
        referrer: referrer || undefined,
        runScripts: "outside-only",
    });
    const window = dom.window as EditorWindow;
    const subscriptions: Record<string, (payload: unknown) => void> = {},
        events: EditorEvent[] = [],
        requests: BrowserRequest[] = [],
        logs: unknown[][] = [],
        sessionRequests: { url: unknown; options: RequestInit | undefined }[] = [],
        timers = new Map<number, () => void>();
    let timerId = 0;
    window.Element.prototype.scrollIntoView = () => {};
    if (popover) {
        window.CSS = { supports: () => true };
        const matches = window.Element.prototype.matches;
        window.Element.prototype.matches = function (this: Element, selector: string) {
            return selector === ":popover-open" ? this.hasAttribute("data-open") : matches.call(this, selector);
        } as typeof window.Element.prototype.matches;
        window.HTMLElement.prototype.showPopover = function () {
            this.setAttribute("data-open", "");
        };
        window.HTMLElement.prototype.hidePopover = function () {
            this.removeAttribute("data-open");
        };
    }
    window.setTimeout = (fn) => {
        const id = ++timerId;
        timers.set(id, () => {
            if (typeof fn === "function") {
                fn();
            }
        });
        return id;
    };
    window.clearTimeout = (id) => {
        if (id !== undefined) {
            timers.delete(id);
        }
    };
    let liveToken = hostToken;
    class HostXHR extends MockXMLHttpRequest {
        aborted = false;
        headers: Record<string, string> = {};
        method = "";
        url = "";
        responseHeaders?: { get(name: string): string | null };
        constructor() {
            super();
            this.status = 0;
            this.aborted = false;
            this.headers = {};
        }
        open(method: string, url: string | URL) {
            this.method = method;
            const target = new URL(url);

            this.url = target.toString();
        }
        setRequestHeader(name: string, value: string) {
            this.headers[name] = value;
        }
        getResponseHeader(name: string) {
            return this.responseHeaders?.get(name) || null;
        }
        send(body: string | URLSearchParams | undefined) {
            const item: BrowserRequest = {
                url: this.url,
                options: {
                    method: this.method,
                    body,
                    headers: this.headers,
                    transport: "iframe-xhr",
                },
                parameters: Object.fromEntries([...new URL(this.url).searchParams, ...new URLSearchParams(body)]),
                xhr: this,
            };
            requests.push(item);
            Promise.resolve()
                .then(() => fetcher(item))
                .then(async (result) => {
                    if (this.aborted) {
                        return;
                    }
                    this.status = result.status;
                    this.responseHeaders = result.headers;
                    this.responseURL = result.url || this.url;
                    this.responseText = JSON.stringify(await result.json());
                    this.onload?.();
                })
                .catch(() => {
                    if (!this.aborted) {
                        this.onerror?.();
                    }
                });
        }
        abort() {
            this.aborted = true;
            this.onabort?.();
        }
    }
    // Keep parent-window globals unavailable to the editor under test.
    for (const name of ["parent", "top", "frameElement", "opener"]) {
        try {
            delete window[name];
        } catch {
            /* Non-configurable in JSDOM. */
        }
    }
    window.fetch = mockFetch(async (url, options) => {
        sessionRequests.push({ url, options });
        return sessionFetcher ? sessionFetcher() : response({ name: "csrf_token", token: liveToken });
    });
    window.XMLHttpRequest = HostXHR as unknown as typeof window.XMLHttpRequest;
    window.subscribe = (name, fn) => {
        subscriptions[name] = fn;
    };
    window.emit = (event) => events.push(json(event));
    Object.assign(
        window.console,
        Object.fromEntries(
            ["error", "debug", "info"].map((level) => [level, (...args: unknown[]) => logs.push(json(args))]),
        ),
    );
    // Execute the shipped resource order, including the shared transport dependency.
    const definition = JSON.parse(source(`${bm}experience/editors/contentful/entryPicker.json`));
    for (const resource of definition.resources.scripts) {
        window.eval(source(`${bm}static/default${resource}`));
    }
    if (prepared && !transport) {
        Object.assign(window, {
            ContentfulPickerTransport: {
                create: (config: Record<string, unknown>) => ({
                    error:
                        config.error ||
                        (!config.searchUrl || !config.sessionUrl || !config.csrf
                            ? "The Contentful picker could not be initialized."
                            : undefined),
                    request(parameters: Record<string, string>, signal?: AbortSignal) {
                        const xhr = {
                            aborted: false,
                            abort() {
                                this.aborted = true;
                            },
                        };
                        signal?.addEventListener("abort", () => xhr.abort(), {
                            once: true,
                        });
                        const item: BrowserRequest = {
                            url: String(config.searchUrl),
                            parameters,
                            options: {
                                method: "POST",
                                body: new URLSearchParams(parameters),
                                headers: {},
                                transport: "prepared",
                            },
                            xhr,
                        };
                        return Promise.resolve()
                            .then(() => {
                                if (xhr.aborted) {
                                    throw new window.DOMException("Cancelled", "AbortError");
                                }
                                requests.push(item);
                                return fetcher(item);
                            })
                            .then(async (reply) => {
                                if (xhr.aborted) {
                                    throw new window.DOMException("Cancelled", "AbortError");
                                }
                                const data = await reply.json();
                                if (!reply.ok || !reply.headers.get("content-type")?.includes("application/json")) {
                                    throw Object.assign(new Error("Search unavailable"), {
                                        httpStatus: reply.status,
                                        code:
                                            reply.status === 403 &&
                                            typeof data === "object" &&
                                            data !== null &&
                                            "code" in data
                                                ? data.code
                                                : undefined,
                                    });
                                }
                                return data;
                            });
                    },
                }),
            },
        });
    }
    if (transport) {
        Object.assign(window, {
            ContentfulPickerTransport: { create: () => transport },
        });
    }
    const editor = window.document.querySelector("contentful-entry-editor") as HTMLElement & {
        updateComplete: Promise<boolean>;
    };
    const input = () => window.document.querySelector<HTMLInputElement>("#contentful-entry")!;
    const update = () => editor.updateComplete;
    const dispatch = (name: string, options = {}) =>
        input()!.dispatchEvent(
            name === "keydown" ? new window.KeyboardEvent(name, { ...options, bubbles: true }) : new window.Event(name),
        );
    return {
        window,
        subscriptions,
        events,
        requests,
        sessionRequests,
        logs,
        get input() {
            return input();
        },
        update,
        setHostToken: (token: string) => {
            liveToken = token;
        },
        async ready(value: unknown = null, extra: Record<string, unknown> = {}) {
            const state = {
                config: {
                    searchUrl: "https://bm.example/ContentfulPicker-Search",
                    sessionUrl: "https://bm.example/ContentfulPicker-Session",
                    csrf: { name: "csrf_token" },
                },
                value,
                isRequired: true,
                ...extra,
            };
            subscriptions["sfcc:ready"]({
                ...state,
                config: { ...localization.configuration(), ...state.config },
            });
            await update();
        },
        async type(text: string, isComposing = false) {
            input().value = text;
            input()!.dispatchEvent(new window.InputEvent("input", { isComposing }));
            await update();
        },
        key: async (key: string) => {
            dispatch("keydown", { key });
            await update();
        },
        open: async () => {
            dispatch("focus");
            await update();
        },
        blur: async () => {
            dispatch("blur");
            await update();
        },
        options: () => [...window.document.querySelectorAll('[role="option"]')],
        queuedTimers: () => [...timers.values()],
        flushTimers() {
            const pending = [...timers.values()];
            timers.clear();
            pending.forEach((fn) => fn());
        },
        changes: () => events.filter((event) => event.type === "sfcc:value"),
        status: () => window.document.getElementById("contentful-status")!.textContent,
        close: async () => {
            await settle();
            window.close();
        },
    };
}

const response = (data: unknown, status = 200, contentType = "application/json") => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": contentType }),
    json: async () => data,
});

const settle = () => new Promise((resolve) => setImmediate(resolve));

const deferred = () => {
    let resolve!: (reply: BrowserReply) => void;
    const promise = new Promise<BrowserReply>((done) => {
        resolve = done;
    });
    return { promise, resolve };
};
export {
    ModuleFiles,
    localization,
    bm,
    source,
    entry,
    result,
    summary,
    page,
    server,
    csrf,
    browser,
    response,
    settle,
    deferred,
};
