/**
 * Copyright 2026 Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { LitElement, html, nothing, repeat, keyed } from "./runtime.js";
import type { EditorConfig, Messages, PickerTransport, PickerFailure, AssetSummary, AssetValue } from "./contracts.js";
/**
 * Shared light-DOM image/video editor, used as a property panel or a native breakout selection browser.
 *
 * @remarks
 * Native host subscriptions own configuration and authored values; this component owns rendering and pending
 * lookups. Light DOM preserves the host style and messaging contracts.
 */
class ContentfulAssetEditor extends LitElement {
    /** Native editor configuration for the current host initialization; contains no API credentials. */
    declare config: EditorConfig;
    /** Normalized host selection; only its identifier is published back to Page Designer. */
    declare value: AssetValue;
    /** Whether the current host context requires a selection to be valid. */
    declare required: boolean;
    /** Host-controlled editing lock; prevents user changes while preserving the selection. */
    declare disabled: boolean;
    /** Localized text, number and count formatting for the current editor initialization. */
    declare messages: Messages;
    /** Safe initialization error that blocks editing; empty when transport configuration is usable. */
    declare configError: string;
    /** Whether the current search is pending; saved-selection hydration has its own lifecycle. */
    declare loading: boolean;
    /** Offset for the next search page, or null when no further page is offered. */
    declare nextOffset: number | null;
    /** Search generation used to discard responses superseded by cancellation or another search. */
    declare revision: number;
    /** Selection generation used to discard hydration or modal results for an obsolete value. */
    declare selectionRevision: number;
    /** Pending search debounce timer, cleared when the query or editor lifecycle changes. */
    declare timer: ReturnType<typeof setTimeout> | undefined;
    /** Abort controller for the current search; independent of selection hydration. */
    declare controller: AbortController | undefined;
    /** Stable pagehide listener that disposes pending editor work. */
    declare onPageHide: () => void;
    /** Summary of the current selected asset, hydrated independently of the search grid. */
    declare savedAsset: AssetSummary | null;
    /** Localized saved-asset lookup warning; transient failures do not clear the authored value. */
    declare warning: string;
    /** Localized search failure; separate from saved-selection lookup warnings. */
    declare searchError: string;
    /** Whether the selection is malformed or confirmed absent; separate from transient lookup failures. */
    declare unavailable: boolean;
    /** True in the native breakout browser; false in the compact property editor. */
    declare dialog: boolean;
    /** Resource kind selected by editor configuration, controlling messages, summaries and previews. */
    declare mediaType: "image" | "video";
    /** Deduplicated dialog search results retained in provider order. */
    declare items: AssetSummary[];
    /** Whether the property editor awaits a breakout response; prevents competing edits. */
    declare modalOpen: boolean;
    /** ID last considered by hydration, used to preserve unavailable state across retries of the same value. */
    declare hydrationId: string;
    /** Uncommitted dialog query; typing does not change the selected asset. */
    declare searchText: string;
    /** Abort controller dedicated to exact saved-ID lookup, independent of paged searches. */
    declare hydrationController: AbortController | undefined;
    /** Editor-local BM session transport returning app-owned summaries of the configured resource. */
    declare transport: PickerTransport<AssetSummary>;
    /**
     * Create a media editor ready for native Page Designer initialization.
     */
    constructor() {
        super();
        this.config = {};
        this.value = null;
        this.savedAsset = null;
        this.required = true;
        this.disabled = false;
        this.messages = window.ContentfulLocalization.create({});
        this.configError = "";
        this.warning = "";
        this.searchError = "";
        this.unavailable = false;
        this.loading = false;
        this.dialog = false;
        this.mediaType = "image";
        this.items = [];
        this.nextOffset = null;
        this.revision = 0;
        this.selectionRevision = 0;
        this.modalOpen = false;
        this.hydrationId = "";
        this.searchText = "";
        this.initialize();
    }
    /**
     * Use this element as the container for Lit-managed content.
     *
     * @returns This element as the render container.
     */
    createRenderRoot() {
        // Light DOM preserves the native BM/SLDS cascade and document-level host selectors.
        return this;
    }
    /**
     * Describe an asset’s optional file size for display.
     *
     * @param bytes - Optional original file size in bytes from the trusted asset summary.
     *
     * @returns Localized bytes, KB or MB text using 1024-based thresholds, or empty text when metadata is
     * absent.
     */
    fileSize(bytes: number | undefined) {
        if (bytes == null) {
            return "";
        }
        if (bytes < 1024) {
            return this.messages.text("size.bytes", this.messages.number(bytes));
        }
        if (bytes < 1024 * 1024) {
            return this.messages.text("size.kb", this.messages.number(bytes / 1024, 1));
        }
        return this.messages.text("size.mb", this.messages.number(bytes / (1024 * 1024), 1));
    }
    /**
     * Accept an authored asset selection from the native host.
     *
     * @param value - Untrusted authored selection from a native ready or value event.
     *
     * @remarks
     * Null or undefined clears the field. Malformed non-null input remains invalid, including when the field is
     * optional. Normalization does not publish a replacement value.
     */
    receiveValue(value: unknown) {
        const id = (
            value as {
                /** Raw host field, checked before entering normalized component state. */
                assetId?: unknown;
            } | null
        )?.assetId;
        // A malformed selection remains distinct from an explicitly cleared optional value.
        this.value = value == null ? null : { assetId: typeof id === "string" && id.trim() ? id : "" };
    }
    /**
     * Identify the current usable selection.
     *
     * @returns The normalized identifier, or an empty string when the current value has no usable ID.
     */
    selectedId() {
        return this.value?.assetId || "";
    }
    /**
     * Stop the current search without changing the authored selection.
     *
     * @remarks
     * Saved-selection hydration is independent of search cancellation.
     */
    cancelSearch() {
        clearTimeout(this.timer);
        this.controller?.abort();
        // A response can finish after cancellation; prevent it from updating a later query.
        this.revision++;
        this.loading = false;
    }
    /**
     * Retrieve lookup results from the configured BM endpoint.
     *
     * @param parameters - String-valued lookup parameters for the configured BM resource endpoint.
     *
     * @param signal - Optional caller cancellation covering both CSRF bootstrap and the lookup.
     *
     * @returns The app-owned summary response for the requested lookup.
     *
     * @throws Rejects on session, transport or JSON failures, or with AbortError when the request is cancelled.
     */
    requestItems(parameters: Record<string, string>, signal?: AbortSignal) {
        return this.transport.request(parameters, signal);
    }
    /**
     * Populate the media browser for the current query.
     *
     * @param offset - Page offset, defaulting to zero to replace the grid.
     *
     * @returns Completion after results, handled failures and any appended-card focus update.
     *
     * @remarks
     * Available only in an enabled, configured dialog. The first page replaces results and later pages extend
     * them. Failures provide localized retry guidance, and superseded lookups cannot replace current results.
     */
    async search(offset = 0) {
        this.cancelSearch();
        if (this.disabled || this.configError || !this.dialog) {
            return;
        }
        const current = this.revision;
        const previousCount = this.items.length;
        this.controller = new AbortController();
        this.searchError = "";
        this.loading = true;
        this.validate();
        try {
            const result = await this.requestItems(
                { q: this.searchText.trim(), offset: String(offset) },
                this.controller.signal,
            );
            if (current !== this.revision) {
                return;
            }
            this.items = [
                ...new Map(
                    (offset ? [...this.items, ...result.items] : result.items).map((asset) => [asset.id, asset]),
                ).values(),
            ];
            this.nextOffset = result.nextOffset;
        } catch (caught) {
            const error = caught as PickerFailure;
            if (current !== this.revision || error.name === "AbortError") {
                return;
            }
            this.searchError = this.messages.text(`${this.mediaType}.searchError`);
        } finally {
            if (current === this.revision) {
                this.loading = false;
                this.validate();
                if (offset && !this.searchError) {
                    // The newly appended card must exist before moving keyboard focus to it.
                    await this.updateComplete;
                    this.querySelectorAll<HTMLButtonElement>(".contentful-asset-card")[previousCount]?.focus();
                }
            }
        }
    }
    /**
     * Resolve the saved asset independently of browser search results.
     *
     * @returns Completion of the exact-ID lookup attempt, including handled failures.
     *
     * @remarks
     * A confirmed missing asset is invalid; a temporary lookup failure does not discard the authored value.
     * Retrying a previously confirmed miss preserves that result until a successful lookup establishes
     * availability.
     */
    async hydrateSelection() {
        const current = ++this.selectionRevision;
        this.hydrationController?.abort();
        this.hydrationController = new AbortController();
        const id = this.selectedId();
        this.savedAsset = null;
        this.warning = "";
        // Retrying the same ID must preserve a confirmed miss until a successful lookup disproves it.
        if (id !== this.hydrationId || !id) {
            this.unavailable = Boolean(this.value && !id);
        }
        this.hydrationId = id;
        this.validate();
        if (!id || this.configError || this.disabled) {
            return;
        }
        try {
            const result = await this.requestItems({ assetId: id }, this.hydrationController.signal);
            if (current !== this.selectionRevision) {
                return;
            }
            this.savedAsset = result.items.find((asset) => asset.id === id) || null;
            this.unavailable = !this.savedAsset;
            this.warning = this.unavailable ? this.messages.text(`${this.mediaType}.unavailable`) : "";
        } catch (caught) {
            const error = caught as PickerFailure;
            if (current !== this.selectionRevision || error.name === "AbortError") {
                return;
            }
            this.warning = this.messages.text(`${this.mediaType}.lookupError`);
        }
        if (current === this.selectionRevision) {
            this.validate();
        }
    }
    /**
     * Provide the template for an asset thumbnail.
     *
     * @param asset - Trusted published-image summary with original URL and optional metadata.
     *
     * @returns A template for the asset thumbnail.
     */
    image(asset: AssetSummary) {
        let source = asset.url;
        // Contentful returns asset URLs for its image service; no hostname list is needed.
        // Unsupported formats and oversized files use the original URL.
        if (
            // Match standardized MIME tokens, independently of localized image/video labels.
            /^image\/(jpe?g|png|webp|gif|avif|tiff)$/.test(asset.contentType) &&
            (asset.fileSize === undefined || asset.fileSize <= 100_000_000)
        ) {
            try {
                // Parse only to add image transforms; browser resolution and CSP own URL validity.
                const url = new URL(asset.url, window.origin);
                url.searchParams.set("w", "320");
                url.searchParams.set("h", "200");
                url.searchParams.set("fit", "pad");
                source = url.toString();
            } catch {
                // Keep the original URL when it cannot be parsed for transformations.
            }
        }
        return html`<img alt="" loading="lazy" referrerpolicy="no-referrer" src=${source} />`;
    }
    /**
     * Provide the content for the selected video preview.
     *
     * @param asset - Trusted video summary for the selected preview.
     *
     * @returns Lit content describing the selected video player.
     *
     * @remarks
     * An unchanged selected asset and source preserve the player across unrelated updates.
     */
    video(asset: AssetSummary) {
        // Keep the native player (and playback state) until the selected asset/source identity changes.
        return keyed(
            JSON.stringify([asset.id, asset.url, asset.contentType]),
            html`<video controls preload="metadata" playsinline aria-label=${asset.label} data-asset-id=${asset.id}
                ><source src=${asset.url} type=${asset.contentType}
            /></video>`,
        );
    }
    /**
     * Determine whether the current asset selection satisfies the field contract.
     *
     * @returns False for initialization failure, malformed input or a confirmed missing asset; otherwise true
     * for a usable ID or an explicitly cleared optional field.
     *
     * @remarks
     * An optional field is valid when explicitly cleared, but malformed non-null input remains invalid.
     * Initialization errors invalidate the editor; a temporary lookup failure does not by itself invalidate a
     * usable saved ID.
     */
    validity() {
        const id = this.selectedId();
        return !this.configError && ((!this.required && this.value === null) || Boolean(id && !this.unavailable));
    }
    /**
     * Report the current asset validity to Page Designer.
     *
     * @remarks
     * Selection values are published separately from validity.
     */
    validate() {
        emit({ type: "sfcc:valid", payload: this.validity() });
        this.requestUpdate();
    }
    /**
     * Provide the template for a selectable media result.
     *
     * @param asset - Trusted media summary to display in the dialog grid.
     *
     * @returns A template for the selectable media result.
     */
    card(asset: AssetSummary) {
        // Search cards avoid video players; only the selected video gets an active preview.
        return html`<button
            type="button"
            class="contentful-asset-card"
            ?disabled=${this.disabled || Boolean(this.configError)}
            aria-pressed=${String(asset.id === this.selectedId())}
            @click=${(event: MouseEvent) => this.selectAsset(asset, event.currentTarget as HTMLButtonElement)}
            >${this.mediaType === "video" ? html`<span class="contentful-asset-video-marker" aria-hidden="true">${this.messages.text("video.indicator")}</span>` : this.image(asset)}<span>${asset.label}</span>${asset.width && asset.height ? html`<small>${this.messages.text("dimensions", this.messages.number(asset.width), this.messages.number(asset.height))}</small>` : nothing}${this.mediaType === "video" ? html`<small>${[asset.contentType, asset.fileName, this.fileSize(asset.fileSize)].filter(Boolean).join(" · ")}</small>` : nothing}</button
        >`;
    }
    /**
     * Stage a media result as the dialog’s current selection.
     *
     * @param asset - Trusted summary selected from the dialog results.
     *
     * @param button - Clicked result button to retain keyboard focus.
     *
     * @remarks
     * The parent property changes only after native Apply. Cancelling the dialog preserves the parent’s previous
     * value.
     */
    selectAsset(asset: AssetSummary, button: HTMLButtonElement) {
        if (this.disabled || this.configError) {
            return;
        }
        this.selectionRevision++;
        this.hydrationController?.abort();
        const value = { assetId: asset.id };
        this.value = value;
        this.savedAsset = asset;
        button.focus();
        this.unavailable = false;
        this.warning = "";
        emit({ type: "sfcc:value", payload: value });
        emit({ type: "sfcc:interacted" });
        this.validate();
    }
    /**
     * Provide the preview content appropriate to the current editor context.
     *
     * @returns The appropriate preview content, or Lit’s nothing sentinel when no preview belongs here.
     */
    selectedPreview() {
        if (!this.savedAsset) {
            return nothing;
        }
        if (this.mediaType === "image") {
            return this.image(this.savedAsset);
        }
        return this.dialog ? nothing : this.video(this.savedAsset);
    }
    /**
     * Provide Lit with the media property panel and browser template.
     *
     * @returns The property-panel, media-browser and status template for Lit to render.
     */
    render() {
        const blocked = this.disabled || Boolean(this.configError);
        const error = this.configError || this.searchError || this.warning;
        const caption =
            this.savedAsset?.label ||
            (this.selectedId()
                ? this.messages.text(`${this.mediaType}.saved`, this.selectedId())
                : this.messages.text(`${this.mediaType}.none`));
        let status = this.messages.text(`${this.mediaType}.prompt`);
        if (error) {
            status = error;
        } else if (this.loading) {
            status = this.messages.text("searching");
        } else if (this.dialog) {
            status = this.messages.count(
                `${this.mediaType}.${this.nextOffset !== null ? "resultsMore" : "results"}`,
                this.items.length,
            );
        }
        return html`<div class="slds-form-element"
            ><section
                id="contentful-asset-panel"
                ?hidden=${this.dialog}
                aria-label=${this.messages.text(`${this.mediaType}.panel`)}
                ><div id="contentful-asset-preview"
                    >${this.selectedPreview()}<p class="contentful-asset-caption">${caption}</p></div
                ><div class="contentful-asset-actions"
                    ><button
                        id="contentful-asset-choose"
                        type="button"
                        class="contentful-asset-button"
                        ?disabled=${blocked || this.modalOpen}
                        aria-invalid=${String(!this.validity())}
                        @click=${this.onChoose}
                        >${this.messages.text(`${this.mediaType}.choose`)}</button
                    ><button
                        id="contentful-asset-clear"
                        type="button"
                        class="contentful-asset-button"
                        ?disabled=${blocked || !this.value || this.modalOpen}
                        @click=${this.onClear}
                        >${this.messages.text("clear")}</button
                    ></div
                ></section
            ><section
                id="contentful-asset-browser"
                ?hidden=${!this.dialog}
                aria-label=${this.messages.text(`${this.mediaType}.browser`)}
                ><label class="slds-form-element__label" for="contentful-asset-search"
                    >${this.messages.text(`${this.mediaType}.search`)}</label
                ><input
                    id="contentful-asset-search"
                    class="slds-input"
                    type="search"
                    autocomplete="off"
                    aria-describedby="contentful-asset-status"
                    placeholder=${this.messages.text(`${this.mediaType}.searchPlaceholder`)}
                    ?disabled=${blocked}
                    @input=${this.onInput}
                    @compositionend=${this.onCompositionEnd}
                /><p id="contentful-asset-selection" class="contentful-asset-caption"
                    >${this.messages.text(`${this.mediaType}.selected`, caption)}</p
                ><div id="contentful-asset-dialog-preview" ?hidden=${this.mediaType !== "video"}
                    >${this.dialog && this.mediaType === "video" && this.savedAsset ? this.video(this.savedAsset) : nothing}</div
                ><div
                    id="contentful-asset-grid"
                    class="contentful-asset-grid"
                    role="group"
                    aria-label=${this.messages.text(`${this.mediaType}.choices`)}
                    aria-busy=${String(this.loading)}
                    >${repeat(
                        this.items,
                        (asset) => asset.id,
                        (asset) => this.card(asset),
                    )}</div
                ><button
                    id="contentful-asset-more"
                    type="button"
                    class="contentful-asset-button"
                    ?hidden=${this.nextOffset === null}
                    ?disabled=${blocked || this.loading}
                    @click=${this.onMore}
                    >${this.messages.text(`${this.mediaType}.more`)}</button
                ></section
            ><p
                id="contentful-asset-status"
                class=${`slds-form-element__help${error ? " contentful-asset-status_error" : ""}`}
                role="status"
                aria-live="polite"
                >${status}</p
            ><button
                id="contentful-asset-retry"
                type="button"
                class="contentful-asset-button"
                ?hidden=${Boolean(this.configError) || !(this.searchError || this.warning)}
                ?disabled=${blocked || this.loading}
                @click=${this.onRetry}
                >${this.messages.text("retry")}</button
            ></div
        >`;
    }
    /**
     * Let the administrator choose media through the native breakout dialog.
     *
     * @remarks
     * Only an accepted Apply may replace the property value. Cancel, obsolete responses and responses received
     * while disabled leave it unchanged.
     */
    onChoose() {
        if (this.disabled || this.configError || this.modalOpen) {
            return;
        }
        // Host value changes can supersede a modal while the native dialog is still open.
        const current = this.selectionRevision;
        this.modalOpen = true;
        this.validate();
        emit(
            {
                type: "sfcc:breakout",
                payload: { id: "assetDialog", type: "modal", title: this.messages.text(`${this.mediaType}.dialog`) },
            },
            async (result) => {
                this.modalOpen = false;
                if (
                    !this.disabled &&
                    current === this.selectionRevision &&
                    result.type === "sfcc:breakoutApply" &&
                    typeof result.value?.assetId === "string" &&
                    result.value.assetId.trim().length > 0
                ) {
                    const value = { assetId: result.value.assetId };
                    this.value = value;
                    emit({ type: "sfcc:value", payload: value });
                    this.hydrateSelection();
                }
                emit({ type: "sfcc:interacted" });
                this.validate();
                await this.updateComplete;
                this.querySelector<HTMLButtonElement>("#contentful-asset-choose")!.focus();
            },
        );
    }
    /**
     * Clear the authored asset selection.
     *
     * @remarks
     * Ignored while disabled, misconfigured or awaiting a native modal response.
     */
    onClear() {
        if (this.disabled || this.configError || this.modalOpen) {
            return;
        }
        this.value = null;
        emit({ type: "sfcc:value", payload: null });
        emit({ type: "sfcc:interacted" });
        this.hydrateSelection();
    }
    /**
     * Respond to edits to the media search text.
     *
     * @param event - Native search input event carrying text and composition state.
     *
     * @remarks
     * Typing changes the search draft without changing the saved asset. IME composition is left uninterrupted.
     */
    onInput(event: InputEvent) {
        this.searchText = (event.target as HTMLInputElement).value;
        this.cancelSearch();
        this.items = [];
        this.nextOffset = null;
        this.searchError = "";
        this.validate();
        // Search only completed input; compositionend schedules the final IME text separately.
        if (!event.isComposing) {
            this.timer = setTimeout(() => this.search(), 300);
        }
    }
    /**
     * Schedule a search for the completed IME query.
     */
    onCompositionEnd() {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.search(), 300);
    }
    /**
     * Extend the media results with the next available page.
     *
     * @remarks
     * Ignored while another search is pending or no next page is advertised.
     */
    onMore() {
        if (!this.loading && this.nextOffset !== null) {
            this.search(this.nextOffset);
        }
    }
    /**
     * Retry the lookup responsible for the current media warning.
     *
     * @remarks
     * A search failure retries search; a saved-selection warning retries exact-ID lookup.
     */
    onRetry() {
        if (this.searchError) {
            this.search();
        } else {
            this.hydrateSelection();
        }
    }
    /**
     * Connect the media editor to native Page Designer events.
     *
     * @remarks
     * The host determines media kind, property/dialog context, selection and editing constraints. Dialogs
     * require a staged selection even when the parent property is optional.
     */
    initialize() {
        // Native subscriptions have no unsubscribe handle, so register once per instance.
        subscribe("sfcc:ready", async (state) => {
            this.cancelSearch();
            this.config = state.config;
            this.messages = window.ContentfulLocalization.create(this.config);
            document.documentElement.lang = this.messages.locale;
            document.documentElement.dir = this.messages.direction;
            this.dialog = Boolean(this.config.dialog);
            this.mediaType = this.config.mediaType === "video" ? "video" : "image";

            this.transport = window.ContentfulPickerTransport.create<AssetSummary>(this.config);
            this.configError = this.transport.error;
            this.receiveValue(state.value);
            this.required = this.dialog || state.isRequired;
            this.disabled = state.isDisabled;
            this.items = [];
            this.nextOffset = null;
            this.hydrateSelection();
            if (this.dialog) {
                this.search();
                await this.updateComplete;
                this.querySelector<HTMLInputElement>("input")!.focus();
            }
        });
        subscribe("sfcc:value", (next) => {
            this.receiveValue(next);
            this.hydrateSelection();
        });
        subscribe("sfcc:disabled", (next) => {
            this.disabled = next;
            this.cancelSearch();
            this.selectionRevision++;
            this.hydrationController?.abort();
            this.validate();
            if (!this.disabled) {
                this.hydrateSelection();
                if (this.dialog) {
                    this.search();
                }
            }
        });
        subscribe("sfcc:required", (next) => {
            this.required = this.dialog || next;
            this.validate();
        });
        this.onPageHide = () => this.dispose();
    }
    /**
     * Stop pending media-editor work without changing the authored selection.
     */
    dispose() {
        this.cancelSearch();
        this.selectionRevision++;
        this.hydrationController?.abort();
    }
    /**
     * Activate the editor when it is attached to a document.
     */
    connectedCallback() {
        super.connectedCallback();
        window.addEventListener("pagehide", this.onPageHide);
    }
    /**
     * Release the editor’s document-bound resources when it is detached.
     *
     * @remarks
     * The authored selection is preserved, and pending lookups are superseded.
     */
    disconnectedCallback() {
        window.removeEventListener("pagehide", this.onPageHide);
        super.disconnectedCallback();
        this.dispose();
    }
}
customElements.define("contentful-asset-editor", ContentfulAssetEditor);
document.body.className = "contentful-asset-picker";
document.body.append(document.createElement("contentful-asset-editor"));
