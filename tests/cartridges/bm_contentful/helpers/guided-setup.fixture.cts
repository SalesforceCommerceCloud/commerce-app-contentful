import { type ServiceRequest, type ServiceCallbacks } from "../../../helpers/scenarios.cjs";
import { fixtureRequire } from "../../../helpers/environment.cjs";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import vm = require("node:vm");

const localization = fixtureRequire("./helpers/localization.cjs");

const { parameters } = fixtureRequire("./helpers/http-parameters.cjs");

const { cartridgesRoot } = fixtureRequire("./helpers/package.cjs");

const base = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge");

const read = (file: string) => fs.readFileSync(path.join(base, file), "utf8");

function harness(config: { provider?: (url: URL) => unknown } = {}) {
    let time = 100000;
    let csrf = true;
    let selected = "A";
    let reject = "";
    let rejectStatus = 403;
    let failWrite = false;
    const calls: ServiceRequest[] = [];
    const services: {
        name: unknown;
        callbacks: ServiceCallbacks;
        authentication: string[];
    }[] = [];
    const writes: {
        site: string;
        values: Record<string, string | number | boolean>;
    }[] = [];
    const logs: unknown[][] = [];
    const session: {
        userAuthenticated: boolean;
        privacy: { contentfulGuidedSetup: string | null };
    } = {
        userAuthenticated: true,
        privacy: { contentfulGuidedSetup: null },
    };
    const sites = ["A", "B"].map((name) => ({ getID: () => name }));
    const collection = (items: unknown[]) => ({ items, total: items.length });
    function provider(url: string | URL) {
        const override = config.provider?.(new URL(url));
        if (override !== undefined) {
            return override;
        }
        const route = new URL(url).pathname;
        if (route === "/spaces") {
            return collection([{ sys: { id: "space" }, name: "My space" }]);
        }
        if (route.endsWith("/api_keys/key")) {
            return {
                accessToken: "delivery-secret",
                preview_api_key: { sys: { id: "preview" } },
                environments: [{ sys: { id: "master" } }, { sys: { id: "release" } }],
            };
        }
        if (route.endsWith("/preview_api_keys/preview")) {
            return { accessToken: "preview-secret" };
        }
        if (route.endsWith("/api_keys")) {
            return collection([
                {
                    sys: { id: "key" },
                    name: "Production",
                    accessToken: "hidden-secret",
                    environments: [{ sys: { id: "master" } }, { sys: { id: "release" } }],
                },
            ]);
        }
        if (route.endsWith("/environments")) {
            return collection([
                { sys: { id: "release" }, name: "Main" },
                { sys: { id: "master" }, name: "Main" },
                { sys: { id: "blocked" }, name: "Not enabled" },
            ]);
        }
        if (route.endsWith("/environment_aliases")) {
            return collection([{ sys: { id: "master" }, environment: { sys: { id: "release" } } }]);
        }
        if (route.endsWith("/content_types")) {
            return collection([]);
        }
        throw new Error(`Unexpected provider route ${route}`);
    }
    const probes: { site: string; preview: boolean }[] = [];
    let probeResult = { mode: "Delivery", state: "connected", detail: "Connected" };
    const imports: Record<string, unknown> = {
        "./configuration": {
            credentialTargets: () =>
                [false, true].map((preview) => ({
                    kind: preview ? "preview" : "delivery",
                    isSet: false,
                    url: `https://bm.example/credential/${preview ? "preview" : "delivery"}`,
                })),
        },
        "./status": {
            probe: (site: { getID(): string }, preview: boolean) => {
                probes.push({ site: site.getID(), preview });
                return probeResult;
            },
        },
        "./site": {
            getSelectedSite: () => sites.find((site) => site.getID() === selected) || null,
        },
        "dw/web/CSRFProtection": { validateRequest: () => csrf },
        "int_contentful/cartridge/scripts/uiResources": localization.uiResources(),
        "./preferences": {
            writePreferences: (site: { getID: () => string }, values: Record<string, string | number | boolean>) => {
                if (failWrite) {
                    throw new Error("Write failed");
                }
                writes.push({ site: site.getID(), values });
            },
        },
        "int_contentful/cartridge/scripts/diagnostics": {
            log: (...args: unknown[]) => logs.push(args),
            errorType: () => "Error",
        },
        "dw/svc/LocalServiceRegistry": {
            createService: (name: unknown, callbacks: ServiceCallbacks) => {
                const record = { name, callbacks, authentication: [] as string[] };
                services.push(record);
                const request: ServiceRequest = {
                    url: "",
                    method: "",
                    headers: {},
                    setURL(url: string) {
                        this.url = url;
                    },
                    setRequestMethod(method: string) {
                        this.method = method;
                    },
                    setAuthentication(auth: string) {
                        record.authentication.push(auth);
                    },
                    addHeader(key: string | number, value: string) {
                        this.headers[key] = value;
                    },
                };
                return {
                    call() {
                        callbacks.createRequest(request);
                        calls.push(request);
                        if (reject && request.url.includes(reject)) {
                            return {
                                ok: false,
                                error: rejectStatus,
                                errorMessage: "unsafe-secret",
                            };
                        }
                        return {
                            ok: true,
                            object: callbacks.parseResponse(null, {
                                text: JSON.stringify(provider(request.url)),
                            }),
                        };
                    },
                };
            },
        },
    };
    const module = { exports: {} as typeof import("cartridge/guidedSetup") };
    vm.runInNewContext(read("scripts/guidedSetup.js"), {
        module,
        require: (id: string) => {
            assert.ok(imports[id], id);
            return imports[id];
        },
        Date: class extends Date {
            static now() {
                return time;
            }
        },
    });
    function request(action: string, fields = {}, method = "POST") {
        const request = {
            httpMethod: method,
            httpParameterMap: parameters({ action, ...fields }),
        };
        let status = 0;
        const output: { body?: SetupReply } = {};
        let expired: number | undefined;
        let contentType: unknown;
        const response = {
            setContentType: (value: unknown) => {
                contentType = value;
            },
            setExpires: (value: number) => {
                expired = value;
            },
            setStatus: (value: number) => {
                status = value;
            },
            getWriter: () => ({
                print: (value: string) => {
                    output.body = JSON.parse(value);
                },
            }),
        };
        module.exports.execute(
            request as unknown as dw.system.Request,
            response as unknown as dw.system.Response,
            session as unknown as dw.system.Session,
        );
        return { status, body: output.body ?? {}, expired, contentType };
    }
    function connect(extra = {}) {
        const result = request("connect", {
            personalAccessToken: "pat-secret",
            region: "us",
            ...extra,
        });
        return result;
    }
    return {
        session,
        calls,
        services,
        writes,
        probes,
        setProbe: (value: typeof probeResult) => {
            probeResult = value;
        },
        logs,
        request,
        connect,
        setCsrf: (value: boolean) => {
            csrf = value;
        },
        setSite: (value: string) => {
            selected = value;
        },
        advance: (ms: number) => {
            time += ms;
        },
        reject: (value: string, status = 403) => {
            reject = value;
            rejectStatus = status;
        },
        failWrite: () => {
            failWrite = true;
        },
    };
}

const selection = { spaceId: "space", keyId: "key", environment: "master" };

import { page as browser, tick, type SetupReply } from "./configuration-page.fixture.cjs";
export { SetupReply, read, harness, selection, browser, tick };
