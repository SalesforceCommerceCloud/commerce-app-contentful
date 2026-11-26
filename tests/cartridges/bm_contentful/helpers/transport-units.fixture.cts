import fs = require("node:fs");
import path = require("node:path");
import { JSDOM } from "jsdom";
import { fixtureRequire } from "../../../helpers/environment.cjs";
const { cartridgesRoot } = fixtureRequire("./helpers/package.cjs");
const filename = path.join(
    cartridgesRoot,
    "bm_cartridges/bm_contentful/cartridge/static/default/experience/editors/contentful/transport.js",
);
interface Transport {
    error?: string;
    request(
        parameters: Record<string, string>,
        signal?: AbortSignal,
    ): Promise<{ items: unknown[]; nextOffset: number | null }>;
}
interface Fixture {
    status?: number;
    body?: unknown;
    text?: string;
    responseType?: string | null;
    responseURL?: string;
    mode?: "network" | "timeout" | "throw" | "pending";
    session?: unknown;
    sessionType?: string | null;
    sessionOk?: boolean;
    sessionFailure?: Error;
    onJson?: () => void;
    inheritedOrigin?: boolean;
}
interface XhrRequest {
    method: string;
    url: string;
    asynchronous: boolean;
    headers: Record<string, string>;
    body: string;
    timeout: number;
}
function harness(fixture: Fixture = {}) {
    const dom = new JSDOM("", {
        url: fixture.inheritedOrigin ? "about:srcdoc" : "https://bm.example/editor",
        runScripts: "outside-only",
    });
    if (fixture.inheritedOrigin) {
        Object.defineProperty(dom.window, "origin", { value: "https://bm.example" });
    }
    const logs: unknown[][] = [];
    const sessions: { url: string; options: RequestInit }[] = [];
    const lookups: XhrRequest[] = [];
    let aborts = 0;
    dom.window.console.error = (...args: unknown[]) => logs.push(args);
    Object.assign(dom.window, {
        ContentfulLocalization: {
            create: () => ({
                text: (key: string) =>
                    ({ initError: "Initialization unavailable", originError: "Origin unavailable" })[key] || key,
            }),
        },
        fetch: async (url: string, options: RequestInit) => {
            sessions.push({ url, options });
            if (fixture.sessionFailure) {
                throw fixture.sessionFailure;
            }
            return {
                ok: fixture.sessionOk ?? true,
                headers: { get: () => (fixture.sessionType === undefined ? "application/json" : fixture.sessionType) },
                json: async () => {
                    fixture.onJson?.();
                    return fixture.session ?? { name: "csrf", token: "private-token" };
                },
            };
        },
        XMLHttpRequest: class {
            status = fixture.status ?? 200;
            responseText = fixture.text ?? JSON.stringify(fixture.body ?? { items: [], nextOffset: null });
            responseURL = fixture.responseURL ?? "https://bm.example/Search";
            timeout = 0;
            onload!: () => void;
            onerror!: () => void;
            ontimeout!: () => void;
            onabort!: () => void;
            request: XhrRequest = { method: "", url: "", asynchronous: false, headers: {}, body: "", timeout: 0 };
            open(method: string, url: string, asynchronous: boolean) {
                Object.assign(this.request, { method, url, asynchronous });
            }
            setRequestHeader(key: string, value: string) {
                this.request.headers[key] = value;
            }
            getResponseHeader() {
                return fixture.responseType === undefined ? "application/json" : fixture.responseType;
            }
            abort() {
                aborts++;
                this.onabort();
            }
            send(body: string) {
                Object.assign(this.request, { body, timeout: this.timeout });
                lookups.push(this.request);
                if (fixture.mode === "throw") {
                    throw new Error("private-network-exception");
                }
                if (fixture.mode === "pending") {
                    return;
                }
                if (fixture.mode === "network") {
                    this.onerror();
                } else if (fixture.mode === "timeout") {
                    this.ontimeout();
                } else {
                    this.onload();
                }
            }
        },
    });
    dom.window.eval(fs.readFileSync(filename, "utf8"));
    const factory = (dom.window as unknown as { ContentfulPickerTransport: { create(config: object): Transport } })
        .ContentfulPickerTransport;
    const config = {
        searchUrl: "https://bm.example/Search?csrf=old",
        sessionUrl: "https://bm.example/Session?csrf=old",
        csrf: { name: "csrf" },
    };
    return { dom, logs, factory, config, transport: factory.create(config), sessions, lookups, aborts: () => aborts };
}
async function settle(request: Promise<unknown>) {
    try {
        await request;
    } catch {
        /* Rejection and side effects have separate owning tests. */
    }
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
export { Transport, Fixture, harness, settle, tick };
