import {
    cartridge,
    type CartridgeMocks,
    type PreferenceSiteMock,
    type CartridgeModules,
} from "../helpers/typed-cartridge.cjs";

// Compiled, never executed: removing enforcement makes @ts-expect-error fail the test build.
export function cartridgeContracts(site: Parameters<CartridgeModules["preferences"]["writePreferences"]>[0]) {
    const harness = cartridge({});
    const api = harness.load("preferences");
    api.writePreferences(site, { enabled: false, count: 0, name: "updated" });
    // @ts-expect-error Unknown module names must not degrade to any.
    harness.load("missing");
    // @ts-expect-error Exported function names come from the emitted declarations.
    api.missingMethod();
    // @ts-expect-error Preference updates must be records, not strings.
    api.writePreferences(site, "wrong");
    // @ts-expect-error Structured objects are not supported preference values.
    api.writePreferences(site, { count: {} });
    // @ts-expect-error Native HTTP parameter maps are required at the API boundary.
    harness.load("configuration").parseSubmission({});
    const mocks: CartridgeMocks = {
        "dw/web/CSRFProtection": {
            // @ts-expect-error Mock return types must match the public Script API.
            getTokenName: () => 123,
            generateToken: () => "token",
        },
    };
    void mocks;
    const preferenceMock: PreferenceSiteMock = {
        // @ts-expect-error Mock method names must match the platform footprint.
        getCustomPreferenceValu: () => "wrong",
    };
    void preferenceMock;
}

export function expandedCartridgeContracts() {
    const harness = cartridge({});
    // @ts-expect-error Status probes require a platform Site, not its identifier.
    harness.load("status").probe("merchant", false);
    // @ts-expect-error Picker handlers require native request/response objects.
    harness.load("picker").search({}, {});
    // @ts-expect-error Guided Setup must retain its request/response/session contract.
    harness.load("guidedSetup").execute("request", "response", "session");
    // @ts-expect-error Standalone action names must be registered in the typed harness.
    harness.action("MissingStart");
}
