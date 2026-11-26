import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import { cartridge, resource, mockSite, type CartridgeModules } from "../../helpers/typed-cartridge.cjs";
import type { ProviderResult } from "../../helpers/scenarios.cjs";

type ProbeSite = Parameters<CartridgeModules["status"]["probe"]>[0];
type Mode = "delivery" | "preview";
interface Config {
    spaceId?: string;
    token?: string;
}
interface Options {
    configs?: Partial<Record<Mode, Config>>;
    response?: ProviderResult;
    throws?: boolean;
    translations?: Parameters<typeof resource>[0];
}

function status({
    configs = {},
    response = { ok: true, object: { items: [] } },
    throws = false,
    translations = {},
}: Options = {}) {
    const configCalls: { mode: Mode; site?: ProbeSite }[] = [];
    const fetchCalls: { mode: Mode; site?: ProbeSite }[] = [];
    const logs: unknown[][] = [];
    const site = mockSite({ getID: () => "merchant-A", getPreferences: () => ({ getCustom: () => ({}) }) });
    function config(mode: Mode, options: { site?: ProbeSite } = {}) {
        configCalls.push({ mode, ...options });
        return configs[mode] ?? { spaceId: `${mode}-space`, token: `${mode}-secret` };
    }
    function fetch(mode: Mode, options: { site?: ProbeSite } = {}) {
        fetchCalls.push({ mode, ...options });
        if (throws) {
            throw new Error("upstream private-token");
        }
        return response;
    }
    const api = cartridge({
        "dw/web/Resource": resource(translations),
        "int_contentful/cartridge/scripts/services/cdaService": {
            getConfig: (options: { site?: ProbeSite }) => config("delivery", options),
            getPreviewConfig: (options: { site?: ProbeSite }) => config("preview", options),
            fetchContentTypes: (options: { site?: ProbeSite }) => fetch("delivery", options),
            fetchPreviewContentTypes: (options: { site?: ProbeSite }) => fetch("preview", options),
        },
        "int_contentful/cartridge/scripts/diagnostics": {
            log: (...args: unknown[]) => logs.push(args),
            errorType: (error: { name: string }) => error.name,
        },
    }).load("status");
    return { api, site, configCalls, fetchCalls, logs };
}

describe("status.probe", () => {
    for (const [mode, preview, other, modeLabel] of [
        ["delivery", false, "preview", "Delivery"],
        ["preview", true, "delivery", "Preview"],
    ] as const) {
        test(`${mode} resolves only its own credentials for the selected merchant site`, () => {
            const h = status();
            h.api.probe(h.site, preview);
            assert.deepEqual(h.configCalls, [{ mode, site: h.site }]);
        });
        test(`${mode} forwards the selected merchant site to its content-type fetch`, () => {
            const h = status();
            h.api.probe(h.site, preview);
            assert.deepEqual(h.fetchCalls, [{ mode, site: h.site }]);
        });
        test(`${mode} does not depend on the other API being configured`, () => {
            const h = status({ configs: { [other]: {} } });
            assert.equal(h.api.probe(h.site, preview).state, "connected");
        });
        for (const [label, config] of [
            ["space", { token: "private-token" }],
            ["token", { spaceId: "space" }],
            ["space and token", {}],
        ] as const) {
            test(`${mode} reports not configured when missing ${label}`, () => {
                const h = status({ configs: { [mode]: config } });
                assert.equal(h.api.probe(h.site, preview).state, "notConfigured");
            });
            test(`${mode} skips fetching when missing ${label}`, () => {
                const h = status({ configs: { [mode]: config } });
                h.api.probe(h.site, preview);
                assert.deepEqual(h.fetchCalls, []);
            });
        }
        test(`${mode} returns a safe connected result for an empty collection`, () => {
            const h = status();
            assert.deepEqual(JSON.parse(JSON.stringify(h.api.probe(h.site, preview))), {
                mode: modeLabel,
                state: "connected",
                detail: "Business Manager can access this Contentful environment.",
            });
        });
        test(`${mode} does not serialize credentials or provider content`, () => {
            const h = status({ response: { ok: true, object: { items: [{ secret: "provider-content" }] } } });
            assert.doesNotMatch(
                JSON.stringify(h.api.probe(h.site, preview)),
                /delivery-secret|preview-secret|provider-content/,
            );
        });
    }
    test("localizes the API mode label", () => {
        const h = status({ translations: { contentfulManagement: { "mode.delivery": "Auslieferung" } } });
        assert.equal(h.api.probe(h.site, false).mode, "Auslieferung");
    });
    test("localizes the successful connection detail", () => {
        const h = status({ translations: { contentfulManagement: { "connection.connected": "Verbunden" } } });
        assert.equal(h.api.probe(h.site, false).detail, "Verbunden");
    });

    const failures: { label: string; response: ProviderResult; expected: RegExp; http: boolean }[] = [
        { label: "missing object", response: { ok: true }, expected: /could not be reached/i, http: false },
        {
            label: "non-array items",
            response: { ok: true, object: { items: null } },
            expected: /could not be reached/i,
            http: false,
        },
        { label: "missing items", response: { ok: true, object: {} }, expected: /could not be reached/i, http: false },
        { label: "HTTP 401", response: { ok: false, error: 401 }, expected: /reject|denied/i, http: true },
        { label: "HTTP 403", response: { ok: false, error: 403 }, expected: /reject|denied/i, http: true },
        { label: "HTTP 404", response: { ok: false, error: 404 }, expected: /not found|inaccessible/i, http: true },
        { label: "HTTP 429", response: { ok: false, error: 429 }, expected: /limiting requests/i, http: true },
        ...[100, 500, 599].map((error) => ({
            label: `HTTP ${error}`,
            response: { ok: false, error },
            expected: /could not be reached/i,
            http: true,
        })),
        ...[-1, 600].map((error) => ({
            label: `framework code ${error}`,
            response: { ok: false, error },
            expected: /could not be reached/i,
            http: false,
        })),
    ];
    for (const { label, response, expected, http } of failures) {
        test(`${label} leaves the probe unavailable`, () => {
            const h = status({ response });
            assert.equal(h.api.probe(h.site, false).state, "unavailable");
        });
        test(`${label} returns its localized classification`, () => {
            const h = status({ response });
            assert.match(h.api.probe(h.site, false).detail, expected);
        });
        test(`${label} reports its expected HTTP status suffix presence`, () => {
            const h = status({ response });
            assert.equal(h.api.probe(h.site, false).detail.includes("HTTP"), http);
        });
        test(`${label} does not reveal the raw upstream message`, () => {
            const h = status({ response: { ...response, errorMessage: "upstream private-token" } });
            assert.doesNotMatch(JSON.stringify(h.api.probe(h.site, false)), /private-token/);
        });
    }
    test("returns unavailable when the service throws", () => {
        const h = status({ throws: true });
        assert.equal(h.api.probe(h.site, false).state, "unavailable");
    });
    test("logs only safe metadata when the service throws", () => {
        const h = status({ throws: true });
        h.api.probe(h.site, false);
        assert.deepEqual(JSON.parse(JSON.stringify(h.logs)), [
            ["warn", "management.probe_failed", { errorType: "Error" }],
        ]);
    });
});
