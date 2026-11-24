import type {
    AssetSummary,
    EditorConfig,
    EntrySummary,
} from "../../src/package/cartridges/bm_cartridges/bm_contentful/cartridge/static/default/experience/editors/contentful/contracts.js";

// Typecheck only: these browser contracts are never bundled or executed by the tests.
export function editorContracts(config: EditorConfig, entry: EntrySummary, asset: AssetSummary) {
    const transport = window.ContentfulPickerTransport.create<EntrySummary>(config);
    transport.request({ entryId: entry.id });
    // @ts-expect-error BM request parameters are strings.
    transport.request({ offset: 24 });
    transport.request({ entryId: entry.id }).then((result) => {
        result.items[0].contentType.toUpperCase();
        // @ts-expect-error Entry summaries do not contain media URLs.
        return result.items[0].url;
    });
    emit({ type: "sfcc:value", payload: { entryId: entry.id } });
    emit({ type: "sfcc:value", payload: { assetId: asset.id } });
    // @ts-expect-error Page Designer requires a saved-value object, not a raw ID.
    emit({ type: "sfcc:value", payload: entry.id });
    // @ts-expect-error Only string asset IDs can be persisted.
    emit({ type: "sfcc:value", payload: { assetId: 123 } });
    // @ts-expect-error Native host validity requires a boolean.
    emit({ type: "sfcc:valid", payload: "true" });
    subscribe("sfcc:disabled", (disabled) => {
        const state: boolean = disabled;
        return state;
    });
    // @ts-expect-error Host state flags must not be treated as strings.
    subscribe("sfcc:required", (required: string) => required.toUpperCase());
    // @ts-expect-error Only supported inbound host events can be subscribed to.
    subscribe("sfcc:missing", () => {});
}
