import { cartridge, parameters, resource, type CartridgeModules } from "../../../helpers/typed-cartridge.cjs";
type Site = Parameters<CartridgeModules["preferences"]["writePreferences"]>[0];
type Values = Parameters<CartridgeModules["preferences"]["writePreferences"]>[1];
interface Options {
    selected?: Site | null;
    csrf?: boolean;
    values?: Values;
    parseError?: Error;
    writeError?: Error;
    preferences?: Record<string, unknown>;
    keys?: { delivery?: string; preview?: string };
    translations?: Parameters<typeof resource>[0];
}
/** Native actions execute independently; each collaborator is a recorded unit-boundary stub. */
function actions(options: Options = {}) {
    const preferences = options.preferences || {};
    const site = {
        getID: () => "selected-site",
        getPreferences: () => ({ getCustom: () => preferences }),
    } as unknown as Site;
    const selected = options.selected === undefined ? site : options.selected;
    const values: Values = options.values || { contentfulSpaceId: "updated" };
    const view = {
        page: "Configuration",
        error: selected ? "" : "Select a merchant site",
        saved: false,
        fields: [],
        sections: [],
        csrf: { name: "csrf", token: "fresh-token" },
    };
    const calls = {
        site: 0,
        parse: [] as unknown[],
        writes: [] as [Site, Values][],
        views: [] as (Site | null)[],
        probes: [] as [Site, boolean][],
        logs: [] as unknown[][],
        order: [] as string[],
        delegated: [] as unknown[][],
        responses: [] as unknown[],
    };
    const request = { httpMethod: "POST", httpParameterMap: parameters() };
    const response = {};
    const session = {};
    const diagnostics = { log: (...args: unknown[]) => calls.logs.push(args), errorType: () => "Error" };
    const loader = cartridge({
        "int_contentful/cartridge/scripts/services/cdaService": {
            getConfig: () => ({ token: options.keys?.delivery }),
            getPreviewConfig: () => ({ token: options.keys?.preview }),
        },
        "dw/web/Resource": resource(options.translations),
        "dw/web/CSRFProtection": {
            validateRequest: () => options.csrf !== false,
            getTokenName: () => "csrf",
            generateToken: () => "unused-token",
        },
        "bm_contentful/cartridge/scripts/site": {
            getSelectedSite: () => {
                calls.site++;
                return selected;
            },
        },
        "bm_contentful/cartridge/scripts/configuration": {
            respond: (view: unknown, response: { setExpires?(expires: number): void }) => {
                response.setExpires?.(0);
                calls.responses.push(view);
            },
            parseSubmission: (input: unknown) => {
                calls.order.push("parse");
                calls.parse.push(input);
                if (options.parseError) {
                    throw options.parseError;
                }
                return values;
            },
            view: (selectedSite: Site | null) => {
                calls.order.push("view");
                calls.views.push(selectedSite);
                return view;
            },
        },
        "bm_contentful/cartridge/scripts/preferences": {
            writePreferences: (selectedSite: Site, input: Values) => {
                calls.order.push("write");
                calls.writes.push([selectedSite, input]);
                if (options.writeError) {
                    throw options.writeError;
                }
            },
        },
        "bm_contentful/cartridge/scripts/status": {
            probe: (selectedSite: Site, preview: boolean) => {
                calls.probes.push([selectedSite, preview]);
                return { mode: preview ? "Preview" : "Delivery", state: "connected", detail: "Connected" };
            },
        },
        "bm_contentful/cartridge/scripts/picker": Object.fromEntries(
            ["search", "assets", "videos", "sessionToken"].map((name) => [
                name,
                (...args: unknown[]) => calls.delegated.push([name, ...args]),
            ]),
        ),
        "bm_contentful/cartridge/scripts/guidedSetup": {
            execute: (...args: unknown[]) => calls.delegated.push(["execute", ...args]),
        },
        "int_contentful/cartridge/scripts/diagnostics": diagnostics,
    });
    return { ...loader, calls, selected, site, values, view, request, response, session };
}
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
export { actions, plain };
