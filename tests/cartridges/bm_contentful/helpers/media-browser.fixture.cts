import {
    mockFetch,
    MockXMLHttpRequest,
    type EditorWindow,
    type EditorEvent,
    type JsonResponse,
} from "../../../helpers/scenarios.cjs";
interface BrowserOptions {
    config?: Record<string, unknown>;
    nativeTransport?: boolean;
    required?: boolean;
    transport?: {
        request(parameters: Record<string, string>, signal?: AbortSignal): Promise<unknown>;
    };
    dialog?: boolean;
    mediaType?: string;
    value?: unknown;
    respond?: (params: URLSearchParams) => JsonResponse | Promise<JsonResponse>;
    sessionError?: boolean;
    localized?: object;
}
import { fixtureRequire } from "../../../helpers/environment.cjs";
const localization = fixtureRequire("./helpers/localization.cjs");
import fs = require("node:fs");
import path = require("node:path");
import { JSDOM } from "jsdom";
const { cartridgesRoot } = fixtureRequire("./helpers/package.cjs");
const root = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge");
/** Build the safe image summary that the BM asset endpoint returns to the editor. */
const asset = (id: string | null, label = id) => ({
    id,
    label,
    url: `https://images.ctfassets.net/space/${id}/hash/image.png`,
    width: 640,
    height: 480,
    contentType: "image/png",
    fileSize: 1200,
});
/** Build a published video summary with only metadata promised by Contentful's Asset API. */
const videoAsset = (id: string | null, label = id) => ({
    id,
    label,
    url: `//videos.ctfassets.net/space/${id}/hash/movie.mp4`,
    contentType: "video/mp4",
    fileName: "movie.mp4",
    fileSize: 2_097_152,
});
/** Wrap summaries with the endpoint's next-offset pagination contract. */
const page = (items: unknown[], nextOffset: number | null = null) => ({
    items,
    nextOffset,
    hasMore: nextOffset !== null,
});
/** Allow pending mocked fetch/XHR completions and DOM updates to settle without running the search debounce. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
/** A completion controlled by the owning test, including deliberately late responses. */
function deferred<T>() {
    let resolve!: (result: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((yes, no) => {
        resolve = yes;
        reject = no;
    });
    return { promise, resolve, reject };
}
/**
 * Run the actual browser editor in JSDOM with mocked native-host events and BM transport.
 * Prepared transport is the UI unit boundary; native mode records real session/XHR wiring for contract tests.
 * Native modal chrome, layout and platform authorization are outside this fixture.
 */
function browser({
    config = {},
    nativeTransport = false,
    required = true,
    transport,
    dialog = false,
    mediaType = "image",
    value = null,
    respond = () => page([]),
    sessionError = false,
    localized = localization.configuration(),
}: BrowserOptions = {}) {
    const dom = new JSDOM("<!DOCTYPE html><body></body>", {
        url: "about:srcdoc",
        runScripts: "outside-only",
    });
    const window = dom.window as EditorWindow;
    const endpoint = `https://bm.example/${mediaType === "video" ? "Videos" : "Assets"}`;
    // Give this about:srcdoc fixture an inherited origin for URL resolution.
    Object.defineProperty(window, "origin", { value: "https://bm.example" });
    const listeners: Record<string, (payload: unknown) => void> = {},
        events: EditorEvent[] = [],
        requests: URLSearchParams[] = [],
        callbacks: ((event: EditorEvent) => void)[] = [];
    window.subscribe = (type, fn) => {
        listeners[type] = fn;
    };
    window.emit = (event, callback) => {
        events.push(event);
        if (callback) {
            callbacks.push(callback);
        }
    };
    const diagnostics: unknown[][] = [],
        sessionCalls: { url: string; options: RequestInit }[] = [];
    const xhrCalls: {
        method: unknown;
        url: unknown;
        headers: Record<string, string>;
        body?: URLSearchParams;
    }[] = [];
    const signals: (AbortSignal | undefined)[] = [];
    const scheduled = new Map<number, () => void>();
    let timerId = 0;
    window.setTimeout = ((callback: () => void) => {
        scheduled.set(++timerId, callback);
        return timerId;
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id: number) => {
        scheduled.delete(id);
    }) as typeof window.clearTimeout;
    window.console.error = (...args: unknown[]) => {
        diagnostics.push(args);
    };
    // Remove parent-window globals where JSDOM permits it; top is non-configurable.
    for (const name of ["parent", "top", "frameElement", "opener"]) {
        Reflect.deleteProperty(window, name);
    }
    window.fetch = mockFetch(async (url, options) => {
        sessionCalls.push({ url, options });
        if (sessionError) {
            throw new Error("private upstream exception");
        }
        return {
            ok: true,
            headers: { get: () => "application/json" },
            json: async () => ({ name: "csrf", token: "browser-token" }),
        };
    });
    window.XMLHttpRequest = class extends MockXMLHttpRequest {
        /** Record lookup routing for explicit native transport contract tests. */
        call = {
            method: undefined as unknown,
            url: undefined as unknown,
            headers: {} as Record<string, string>,
            body: undefined as URLSearchParams | undefined,
        };
        open(method: unknown, url: unknown) {
            this.call.method = method;
            this.call.url = url;
            xhrCalls.push(this.call);
        }
        /** Record browser request headers without asserting product policy in setup. */
        setRequestHeader(name: string, value: string) {
            this.call.headers[name] = value;
        }
        /** Present the mocked endpoint response as JSON, as required by the editor. */
        getResponseHeader() {
            return "application/json";
        }
        /** Deliver the cancellation event used by the editor's stale-request handling. */
        abort() {
            this.onabort?.();
        }
        /** Record the form and deliver the completion controlled by the owning test. */
        send(body: string | URLSearchParams | Record<string, string> | string[][] | undefined) {
            const params = new URLSearchParams(body);
            this.call.body = params;
            requests.push(params);
            Promise.resolve(respond(params)).then((result) => {
                this.status = result.status || 200;
                this.responseText = JSON.stringify(result.body || result);
                this.responseURL = result.responseURL || endpoint;
                this.onload();
            });
        }
    } as unknown as typeof window.XMLHttpRequest;
    // Match Page Designer's ordered script resources for both the trigger and its modal.
    const definition = JSON.parse(
        fs.readFileSync(
            path.join(
                root,
                `experience/editors/contentful/${mediaType === "video" ? "video" : "asset"}${dialog ? "Dialog" : "Picker"}.json`,
            ),
            "utf8",
        ),
    );
    for (const resource of definition.resources.scripts) {
        window.eval(fs.readFileSync(path.join(root, `static/default${resource}`), "utf8"));
    }
    if (!nativeTransport || transport) {
        const prepared = transport || {
            error: config.error || "",
            request(parameters: Record<string, string>, signal?: AbortSignal) {
                const params = new URLSearchParams(parameters);
                requests.push(params);
                signals.push(signal);
                return Promise.resolve(respond(params)).then((result) => {
                    if (result.status && result.status >= 400) {
                        throw new Error("Prepared lookup failed");
                    }
                    return result.body || result;
                });
            },
        };
        Object.assign(window, {
            ContentfulPickerTransport: {
                create: (configuration: Record<string, unknown>) =>
                    transport || { ...prepared, error: configuration.error || "" },
            },
        });
    }
    listeners["sfcc:ready"]({
        config: {
            ...localized,
            dialog,
            mediaType,
            sessionUrl: "https://bm.example/Session",
            searchUrl: endpoint,
            csrf: { name: "csrf" },
            ...config,
        },
        value,
        isRequired: required,
    });
    return {
        update: () =>
            (
                window.document.querySelector("contentful-asset-editor") as HTMLElement & {
                    updateComplete: Promise<boolean>;
                }
            ).updateComplete,
        window,
        document: window.document,
        events,
        requests,
        callbacks,
        listeners,
        diagnostics,
        sessionCalls,
        xhrCalls,
        signals,
        runTimers() {
            const work = [...scheduled.values()];
            scheduled.clear();
            work.forEach((fn) => fn());
        },
        pendingTimers: () => scheduled.size,
        close: () => window.close(),
    };
}

export { browser, asset, videoAsset, page, settle, deferred, localization };
export type { BrowserOptions };
