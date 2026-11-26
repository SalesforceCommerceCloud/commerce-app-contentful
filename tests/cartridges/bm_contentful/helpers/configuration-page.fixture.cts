import { credentialTargets } from "./credential-targets.fixture.cjs";
import { JSDOM } from "jsdom";
import fs = require("node:fs");
import path = require("node:path");
type ConfigurationModel = ReturnType<typeof import("cartridge/configuration").view>;
import { fixtureRequire } from "../../../helpers/environment.cjs";
import { cartridge, mockSite, resource } from "../../../helpers/typed-cartridge.cjs";
import { mockFetch } from "../../../helpers/scenarios.cjs";
const { cartridgesRoot } = fixtureRequire("./helpers/package.cjs");
const root = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge");
export const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
export function model(values: Record<string, unknown> = {}): ConfigurationModel {
    const result = cartridge({
        ...credentialTargets(),
        "dw/web/Resource": resource(),
        "dw/web/CSRFProtection": { getTokenName: () => "csrf_token", generateToken: () => "csrf-value" },
    })
        .load("configuration")
        .view(
            mockSite({
                getID: () => "A",
                getPreferences: () => ({ getCustom: () => values as dw.object.CustomAttributes }),
            }),
        );
    return result;
}
export interface Choice {
    id: string;
    label: string;
    spaceId?: string;
    environments?: string[];
}
export interface SetupReply {
    connected?: boolean;
    spaces?: Choice[];
    keys?: Choice[];
    aliases?: Choice[];
    environments?: Choice[];
    snippet?: string;
    credentials?: import("bm-cartridge/cartridge/static/default/contentful/configuration-contracts").SetupCredential[];
    state?: string;
    isSet?: boolean;
    detail?: string;
    code?: string;
    error?: string;
}
export interface Failure {
    action: string;
    status?: number;
    code?: string;
    contentType?: string;
}
export interface PageOptions {
    beforeStart?: (document: Document) => void;
    documentUrl?: string;
    disconnected?: boolean;
    failure?: Failure;
    spaces?: Choice[];
    keys?: Choice[];
    options?: (parameters: Record<string, string>) => SetupReply | Promise<SetupReply>;
    initial?: ConfigurationModel;
    refresh?: () => ConfigurationModel | Promise<ConfigurationModel>;
    check?: (parameters: Record<string, string>) => SetupReply | Promise<SetupReply>;
    save?: (parameters: Record<string, string>) => ConfigurationModel | Promise<ConfigurationModel>;
}
function encode(text: string) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
export function page(fixture: PageOptions = {}) {
    const initial =
        fixture.initial ||
        model({
            contentfulSpaceId: "old-space",
        });
    const dom = new JSDOM(
        `<contentful-configuration data-initial-model="${encode(JSON.stringify(initial))}" data-endpoint="https://bm.example/setup" data-save-url="https://bm.example/save" data-configuration-url="https://bm.example/configuration-data" data-icons="/bm/slds/icons/utility-sprite/svg/symbols.svg"></contentful-configuration><input id="outside">`,
        { url: fixture.documentUrl ?? "https://bm.example/configuration", runScripts: "outside-only" },
    );
    const timers = new Map<number, { callback: () => void; delay: number }>();
    let nextTimer = 0;
    dom.window.setTimeout = (callback, delay = 0) => {
        const id = ++nextTimer;
        timers.set(id, { callback: callback as () => void, delay });
        return id;
    };
    dom.window.clearTimeout = (id) => {
        if (id !== undefined) {
            timers.delete(id);
        }
    };
    const calls: { url: string; options: RequestInit; params: Record<string, string> }[] = [];
    const replies: SetupReply[] = [];
    let connected = !fixture.disconnected,
        requestFailure = fixture.failure,
        refreshFails = false,
        saveFailure: SetupReply | undefined;
    let exportReply: SetupReply = {
        credentials: initial.credentials.map((target) => ({
            ...target,
            token: target.kind === "delivery" ? "delivery-secret" : "preview-secret",
        })),
        snippet: 'CONTENTFUL_CDA_TOKEN="delivery-secret"\nCONTENTFUL_PREVIEW_TOKEN="preview-secret"',
    };
    dom.window.fetch = mockFetch(async (url, options) => {
        const params = Object.fromEntries(new URLSearchParams(String(options.body)));
        calls.push({ url, options, params });
        if (options.method !== "POST") {
            return {
                ok: !refreshFails,
                status: refreshFails ? 503 : 200,
                headers: { get: () => "application/json" },
                json: async () =>
                    fixture.refresh ? await fixture.refresh() : model({ contentfulSpaceId: "saved-space" }),
            };
        }
        if (url === "https://bm.example/save") {
            const fresh = fixture.save
                ? await fixture.save(params)
                : model({
                      contentfulSpaceId: params.contentfulSpaceId,
                      contentfulPreviewInspector: params.contentfulPreviewInspector === "true",
                  });
            if (!fixture.save) {
                fresh.saved = true;
            }
            return { ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => fresh };
        }
        if (requestFailure?.action === params.action) {
            if (["setup_expired", "management_unauthorized"].includes(requestFailure.code!)) {
                connected = false;
            }
            return {
                ok: false,
                status: requestFailure.status ?? 400,
                headers: { get: () => requestFailure!.contentType ?? "application/json" },
                json: async () => ({ code: requestFailure!.code, error: "unsafe upstream secret <img src=x>" }),
            };
        }
        let reply: SetupReply = {};
        if (params.action === "resume") {
            reply = connected
                ? {
                      connected: true,
                      spaces: fixture.spaces ?? [
                          { id: "space", label: "Space <name>" },
                          { id: "other", label: "Other space" },
                      ],
                  }
                : { connected: false };
        }
        if (params.action === "connect") {
            connected = true;
            reply = { connected: true };
        }
        if (params.action === "options") {
            reply = fixture.options
                ? await fixture.options(params)
                : {
                      keys: fixture.keys ?? [
                          {
                              id: "key",
                              spaceId: params.spaceId,
                              label: "Delivery <name>",
                              environments: ["master", "release"],
                          },
                          { id: "other-key", spaceId: params.spaceId, label: "Other key", environments: ["blocked"] },
                      ],
                      aliases: [{ id: "master", label: "master" }],
                      environments: [
                          { id: "release", label: "Main (release)" },
                          { id: "blocked", label: "Not enabled" },
                      ],
                  };
        }
        if (params.action === "checkCredential") {
            reply = fixture.check
                ? await fixture.check(params)
                : { state: "connected", detail: "Connected", isSet: true };
        }
        if (params.action === "save") {
            reply = saveFailure || exportReply;
        }
        if (
            (params.action === "save" && !saveFailure) ||
            params.action === "cancel" ||
            ["setup_expired", "management_unauthorized"].includes(reply.code!)
        ) {
            connected = false;
        }
        replies.push(reply);
        return {
            ok: !(params.action === "save" && saveFailure),
            status: 200,
            headers: { get: () => "application/json" },
            json: async () => reply,
        };
    });
    const popovers: { method: string; id: string; source?: Element | null }[] = [];
    Object.assign(dom.window.HTMLElement.prototype, {
        showPopover(this: HTMLElement, options?: ShowPopoverOptions) {
            popovers.push({ method: "show", id: this.id, source: options?.source });
        },
        hidePopover(this: HTMLElement) {
            popovers.push({ method: "hide", id: this.id });
        },
    });
    fixture.beforeStart?.(dom.window.document);
    for (const file of ["experience/editors/contentful/vendor/lit.js", "contentful/configuration.js"]) {
        dom.window.eval(fs.readFileSync(path.join(root, "static/default", file), "utf8"));
    }
    const element = dom.window.document.querySelector("contentful-configuration") as HTMLElement & {
        updateComplete: Promise<boolean>;
    };
    return {
        dom,
        document: dom.window.document,
        calls,
        replies,
        timers,
        popovers,
        update: () => element.updateComplete,
        runTimers() {
            const work = [...timers.values()];
            timers.clear();
            work.forEach(({ callback }) => callback());
        },
        failRequest: (failure: Failure) => {
            requestFailure = failure;
        },
        failSave: (code: string) => {
            saveFailure = { code, error: "unsafe upstream secret <img src=x>" };
        },
        failRefresh: () => {
            refreshFails = true;
        },
        setExport: (value: SetupReply) => {
            exportReply = { credentials: [], ...value };
        },
    };
}
