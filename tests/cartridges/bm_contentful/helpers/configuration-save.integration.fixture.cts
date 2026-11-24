import { credentialTargets } from "./credential-targets.fixture.cjs";
import { cartridge, parameters, resource } from "../../../helpers/typed-cartridge.cjs";
interface Options {
    selected?: string;
    reject?: string;
}
/** Explicit integration boundary: real selection, parsing, verified persistence and view construction. */
function configurationSave(options: Options = {}) {
    const values: Record<string, Record<string, string | number | boolean>> = {
        A: {
            contentfulSpaceId: "space-a",
            contentfulCdaToken: "delivery-secret",
            contentfulPreviewToken: "preview-secret",
            unrelated: "keep",
        },
        B: { contentfulSpaceId: "space-b" },
    };
    const sites = Object.fromEntries(
        Object.keys(values).map((id) => [
            id,
            {
                getID: () => id,
                getPreferences: () => ({
                    getCustom: () => values[id],
                    describe: () => ({ getCustomAttributeDefinition: () => ({}) }),
                }),
                getCustomPreferenceValue: (key: string) => values[id][key],
                setCustomPreferenceValue: (key: string, value: string | number | boolean) => {
                    if (key !== options.reject) {
                        values[id][key] = value;
                    }
                },
            },
        ]),
    );
    const current = sites[options.selected || "A"] || { getID: () => "Sites-Site" };
    const logs: unknown[][] = [];
    let token = 0;
    const loader = cartridge({
        ...credentialTargets(),
        "dw/web/Resource": resource(),
        "dw/system/Site": { getCurrent: () => current, getAllSites: () => ({ toArray: () => Object.values(sites) }) },
        "dw/web/CSRFProtection": {
            validateRequest: () => true,
            getTokenName: () => "csrf",
            generateToken: () => `fresh-${++token}`,
        },
        "dw/system/Transaction": {
            wrap<T>(work: () => T) {
                const before = Object.fromEntries(
                    Object.entries(values).map(([id, preferences]) => [id, { ...preferences }]),
                );
                try {
                    return work();
                } catch (error) {
                    Object.assign(values, before);
                    throw error;
                }
            },
        },
        "int_contentful/cartridge/scripts/diagnostics": {
            log: (...args: unknown[]) => logs.push(args),
            errorType: () => "Error",
        },
    });
    function save(input: Record<string, unknown> = {}) {
        return loader.action(
            "ConfigurationSave",
            { httpMethod: "POST", httpParameterMap: parameters(input) },
            { setExpires() {}, setContentType() {}, getWriter: () => ({ print() {} }) },
        ).ContentfulManagement;
    }
    return { values, logs, save, start: () => loader.action("ConfigurationStart").ContentfulManagement };
}
export { configurationSave };
