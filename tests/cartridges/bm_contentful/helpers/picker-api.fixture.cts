import { cartridge, parameters, resource, type CartridgeModules } from "../../../helpers/typed-cartridge.cjs";
type Picker = CartridgeModules["picker"];
type Lookup = "search" | "assets" | "videos";
type Request = Parameters<Picker["search"]>[0];
type Response = Parameters<Picker["search"]>[1];
interface Options {
    method?: string;
    csrf?: boolean;
    selected?: boolean;
    values?: Record<string, unknown>;
    header?: string;
    failure?: unknown;
}
/** Load only picker.ts; native adapters, selected-site resolution and HTTP services are collaborators. */
export function pickerAPI(options: Options = {}) {
    const selected = { getID: () => "merchant" };
    const result = {
        items: [],
        hasMore: false,
        nextOffset: null,
        contentTypeNames: {},
    };
    const calls = {
        lookups: [] as { endpoint: Lookup; options: unknown }[],
        logs: [] as unknown[][],
        errorTypes: [] as unknown[],
        csrf: 0,
        generated: 0,
        selected: 0,
    };
    const output = {
        status: 0,
        type: "",
        expires: -1,
        headers: {} as Record<string, string>,
        body: "",
    };
    const request = {
        httpMethod: options.method || "POST",
        httpParameterMap: parameters(options.values),
        httpHeaders: {
            get: () => (options.header === undefined ? "XMLHttpRequest" : options.header),
        },
    } as unknown as Request;
    const response = {
        setContentType: (type: string) => {
            output.type = type;
        },
        setExpires: (expires: number) => {
            output.expires = expires;
        },
        setStatus: (status: number) => {
            output.status = status;
        },
        setHttpHeader: (name: string, value: string) => {
            output.headers[name] = value;
        },
        getWriter: () => ({
            print: (body: string) => {
                output.body += body;
            },
        }),
    } as unknown as Response;
    const lookup = (endpoint: Lookup) => (input: unknown) => {
        calls.lookups.push({ endpoint, options: input });
        if (options.failure !== undefined) {
            throw options.failure;
        }
        return result;
    };
    const api = cartridge({
        "dw/web/Resource": resource(),
        "dw/web/CSRFProtection": {
            validateRequest: () => {
                calls.csrf++;
                return options.csrf !== false;
            },
            getTokenName: () => "csrf",
            generateToken: () => {
                calls.generated++;
                return "browser-token";
            },
        },
        "./site": {
            getSelectedSite: () => {
                calls.selected++;
                return options.selected === false ? null : selected;
            },
        },
        "int_contentful/cartridge/scripts/services/cdaService": {
            searchContentEntries: lookup("search"),
            searchContentAssets: lookup("assets"),
            searchContentVideoAssets: lookup("videos"),
        },
        "int_contentful/cartridge/scripts/diagnostics": {
            log: (...args: unknown[]) => calls.logs.push(args),
            errorType: (error: unknown) => {
                calls.errorTypes.push(error);
                return "Error";
            },
        },
    }).load("picker");
    return {
        api,
        calls,
        output,
        selected,
        result,
        run(endpoint: keyof Picker) {
            api[endpoint](request, response);
            return JSON.parse(output.body);
        },
    };
}
export const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
