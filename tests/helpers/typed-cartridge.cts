import { fixtureRequire } from "./environment.cjs";
export { repositoryRoot } from "./environment.cjs";
import type Transaction = require("dw/system/Transaction");
import type Resource = require("dw/web/Resource");
import type CSRFProtection = require("dw/web/CSRFProtection");
import type HttpParameterMap = require("dw/web/HttpParameterMap");

export interface CartridgeModules {
    preferences: typeof import("cartridge/preferences");
    configuration: typeof import("cartridge/configuration");
    status: typeof import("cartridge/status");
    site: typeof import("cartridge/site");
    picker: typeof import("cartridge/picker");
    guidedSetup: typeof import("cartridge/guidedSetup");
    localization: typeof import("cartridge/localization");
}
export interface CartridgeMocks {
    [module: string]: unknown;
    "dw/system/Transaction"?: Pick<typeof Transaction, "wrap">;
    "dw/web/Resource"?: Pick<typeof Resource, "msg" | "msgf">;
    "dw/web/CSRFProtection"?: Pick<typeof CSRFProtection, "getTokenName" | "generateToken"> &
        Partial<Pick<typeof CSRFProtection, "validateRequest">>;
}
type ConfigurationView = ReturnType<CartridgeModules["configuration"]["view"]>;
export interface ManagementView extends Partial<ConfigurationView> {
    error: string;
    environment?: string;
    spaceId?: string;
    deliveryKeySet?: boolean;
    previewKeySet?: boolean;
    connections?: ReturnType<CartridgeModules["status"]["probe"]>[];
    contentModelsUrl?: string;
    permissionParts?: string[];
}
type PageAction = "ConfigurationStart" | "ConfigurationSave" | "ConfigurationData" | "StatusStart" | "PickerStart";
type DelegatingAction = "GuidedSetupStart" | "PickerSearch" | "PickerAssets" | "PickerVideos" | "PickerSession";
type ActionOutputs = { [Name in PageAction]: { ContentfulManagement: ManagementView } } & {
    [Name in DelegatingAction]: Record<string, never>;
};
interface TypedCartridge {
    action<Name extends keyof ActionOutputs>(
        name: Name,
        request?: unknown,
        response?: unknown,
        session?: unknown,
    ): ActionOutputs[Name];
    load<K extends keyof CartridgeModules>(name: K): CartridgeModules[K];
}
/** Trust the VM boundary once; exported types come from compiler-generated declarations. */
export function cartridge(mocks: CartridgeMocks): TypedCartridge {
    const runtime = fixtureRequire("./helpers/cartridge.cjs");
    return runtime.cartridge(mocks) as TypedCartridge;
}

type Site = Parameters<CartridgeModules["preferences"]["writePreferences"]>[0];
type SitePreferences = ReturnType<Site["getPreferences"]>;
type Definitions = ReturnType<SitePreferences["describe"]>;
export type PreferenceSiteMock = Pick<Site, "getCustomPreferenceValue" | "setCustomPreferenceValue"> & {
    getPreferences(): {
        describe(): {
            getCustomAttributeDefinition(
                ...args: Parameters<Definitions["getCustomAttributeDefinition"]>
            ): object | null;
        };
    };
};
export type ConfigurationSiteMock = Pick<Site, "getID"> & {
    getPreferences(): Pick<SitePreferences, "getCustom">;
};
/** Mocks implement consumed members only; full native objects are supplied by Commerce. */
export function mockSite(mock: PreferenceSiteMock | ConfigurationSiteMock): Site {
    return mock as Site;
}
export function parameters(values: Record<string, unknown> = {}): HttpParameterMap {
    const runtime = fixtureRequire("./helpers/http-parameters.cjs");
    return runtime.parameters(values) as HttpParameterMap;
}
export function resource(
    overrides: Record<string, Record<string, string>> = {},
): Pick<typeof Resource, "msg" | "msgf"> {
    const runtime = fixtureRequire("./helpers/localization.cjs");
    return runtime.resource(overrides) as Pick<typeof Resource, "msg" | "msgf">;
}
