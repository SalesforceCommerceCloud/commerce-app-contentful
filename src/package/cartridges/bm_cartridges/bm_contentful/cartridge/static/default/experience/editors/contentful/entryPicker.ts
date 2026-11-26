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
import { LitElement, html, nothing } from "./runtime.js";
import type {
    EditorConfig,
    Messages,
    PickerTransport,
    PickerFailure,
    EntrySummary,
    EntryChoice,
    EntryValue,
} from "./contracts.js";
/**
 * Light-DOM Page Designer entry combobox; search drafts never become authored values until a choice is
 * committed.
 *
 * @remarks
 * Native host subscriptions own configuration and authored values; this component owns rendering and pending
 * lookups. Light DOM preserves the host style and messaging contracts.
 */
class ContentfulEntryEditor extends LitElement {
    /** Lit-managed fields that redraw keyboard highlighting and the editable text independently. */
    static properties = { activeIndex: { state: true }, inputText: { state: true } };
    /** Native editor configuration for the current host initialization; contains no API credentials. */
    declare config: EditorConfig;
    /** Normalized host selection; only its identifier is published back to Page Designer. */
    declare value: EntryValue;
    /** Hydrated label for the current saved ID, independent of the visible search results. */
    declare savedEntry: Pick<EntrySummary, "id" | "label"> | null;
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
    /** Current deduplicated search results; display sorting never mutates this list. */
    declare entries: EntrySummary[];
    /** Accumulated model display names for this host initialization; IDs provide the fallback. */
    declare contentTypeNames: Record<string, string> | null;
    /** Cached first-page recent entries; null means that no recent listing has been loaded. */
    declare recentEntries: EntrySummary[] | null;
    /** Whether the bounded recent listing omitted entries and should prompt a text search. */
    declare recentHasMore: boolean;
    /** True only after the current saved ID is confirmed absent, not after a transient failure. */
    declare selectionUnavailable: boolean;
    /** Localized saved-ID lookup warning that does not replace search failure state. */
    declare selectionWarning: string;
    /** Localized search failure; separate from saved-selection lookup warnings. */
    declare searchError: string;
    /** Whether the combobox listbox is open. */
    declare expanded: boolean;
    /** Current search text while open; distinct from the saved label shown when closed. */
    declare query: string;
    /** Keyboard-highlighted index into choices, including synthetic clear and pagination rows; -1 means none. */
    declare activeIndex: number;
    /** Text displayed in the input, allowing drafts without modifying the saved selection. */
    declare inputText: string;
    /** Whether both Popover and CSS anchor positioning support the top-layer listbox. */
    declare anchoredPopover: boolean;
    /** Editor-local BM session transport returning app-owned summaries of the configured resource. */
    declare transport: PickerTransport<EntrySummary>;
    /**
     * Create an entry editor ready for native Page Designer initialization.
     */
    constructor() {
        super();
        this.entries = [];
        this.contentTypeNames = null;
        this.recentEntries = null;
        this.recentHasMore = false;
        this.value = null;
        this.savedEntry = null;
        this.selectionUnavailable = false;
        this.selectionWarning = "";
        this.searchError = "";
        this.config = {};
        this.loading = false;
        this.nextOffset = null;
        this.revision = 0;
        this.selectionRevision = 0;
        this.required = true;
        this.disabled = false;
        this.configError = "";
        this.messages = window.ContentfulLocalization.create({});
        this.expanded = false;
        this.query = "";
        this.activeIndex = -1;
        this.inputText = "";
        this.anchoredPopover =
            typeof HTMLElement.prototype.showPopover === "function" &&
            typeof CSS !== "undefined" &&
            CSS.supports("position-anchor", "--contentful-entry") &&
            CSS.supports("inset-block-start", "anchor(end)") &&
            CSS.supports("inline-size", "anchor-size(inline)");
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
     * Accept an authored entry selection from the native host.
     *
     * @param value - Untrusted authored value from sfcc:ready or sfcc:value.
     *
     * @remarks
     * Normalizes untrusted input without publishing a replacement value. Selection lookup is a separate
     * operation.
     */
    receiveValue(value: unknown) {
        const id = (
            value as {
                /** Raw host field, checked before entering normalized component state. */
                entryId?: unknown;
            } | null
        )?.entryId;
        this.value = typeof id === "string" ? { entryId: id } : null;
    }
    /**
     * Identify the current usable selection.
     *
     * @returns The normalized identifier, or an empty string when the current value has no usable ID.
     */
    selectedId() {
        return this.value?.entryId || "";
    }
    /**
     * Describe the current selection for display.
     *
     * @returns The matching hydrated label, localized saved-ID fallback, or empty text for no selection.
     */
    selectedLabel() {
        const entry = this.savedEntry?.id === this.selectedId() ? this.savedEntry : null;
        if (entry) {
            return entry.label;
        }
        return this.selectedId() ? this.messages.text("entry.saved", this.selectedId()) : "";
    }
    /**
     * Order display names according to the editor locale.
     *
     * @param left - First localized display name.
     *
     * @param right - Second localized display name.
     *
     * @returns Locale comparison ordering with base sensitivity and natural numeric ordering.
     */
    compareNames(left: string, right: string) {
        return left.localeCompare(right, this.messages.locale, { sensitivity: "base", numeric: true });
    }
    /**
     * Carry out the selected combobox action.
     *
     * @param index - Index into choices, including synthetic clear and load-more rows.
     *
     * @remarks
     * A selectable entry commits its ID, the clear row removes the selection, and the load-more row requests
     * another page without changing the value. Ignored when editing is blocked or the requested row no longer
     * exists.
     */
    choose(index: number) {
        const choice = this.choices[index];
        if (this.disabled || this.configError || !choice) {
            return;
        }
        if (choice.loadMore) {
            this.search(this.query, this.nextOffset!);
            return;
        }
        this.selectionRevision++;
        this.savedEntry = choice.id ? choice : null;
        this.selectionUnavailable = false;
        this.selectionWarning = "";
        const value = this.savedEntry ? { entryId: this.savedEntry.id } : null;
        this.value = value;
        this.close();
        emit({ type: "sfcc:value", payload: value });
        emit({ type: "sfcc:interacted" });
    }
    /**
     * Describe an entry model for display.
     *
     * @param id - Opaque Contentful model ID from a trusted entry summary.
     *
     * @returns An own dictionary display name when known, otherwise the original ID.
     */
    contentTypeLabel(id: string) {
        return this.contentTypeNames && Object.hasOwn(this.contentTypeNames, id) ? this.contentTypeNames[id] : id;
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
        // A response can finish after cancellation; invalidate it even if no request is active.
        this.revision++;
        this.loading = false;
    }
    /**
     * Retrieve entry summaries and model display names for the editor.
     *
     * @param parameters - String-valued lookup parameters for the configured BM resource endpoint.
     *
     * @param signal - Optional caller cancellation covering both CSRF bootstrap and the lookup.
     *
     * @returns The app-owned summary response for the requested lookup.
     *
     * @throws Rejects on session, transport or JSON failures, or with AbortError when the request is cancelled.
     */
    async requestItems(parameters: Record<string, string>, signal?: AbortSignal) {
        const requestConfig = this.config;
        const result = await this.transport.request(parameters, signal);
        // A late request from an older host initialization must not populate the new name cache.
        if (this.config === requestConfig && result.contentTypeNames) {
            this.contentTypeNames = { ...this.contentTypeNames, ...result.contentTypeNames };
        }
        return result;
    }
    /**
     * Populate the combobox for the current search query.
     *
     * @param text - Query draft; surrounding whitespace is removed before transport.
     *
     * @param offset - Page offset to append, defaulting to zero for a replacement search.
     *
     * @returns Completion of this search attempt, including handled errors and superseded responses.
     *
     * @remarks
     * A new query replaces results; pagination adds results. A blank query offers bounded recent entries.
     * Ordinary lookup failures become localized guidance, and superseded searches cannot replace current
     * results.
     */
    async search(text: string, offset = 0) {
        this.cancelSearch();
        if (this.disabled || this.configError) {
            return;
        }
        const current = this.revision;
        this.searchError = "";
        if (!text.trim() && this.recentEntries !== null) {
            this.entries = this.recentEntries;
            this.nextOffset = null;
            this.refresh();
            return;
        }
        this.controller = new AbortController();
        this.loading = true;
        this.refresh();
        try {
            const result = await this.requestItems({ q: text.trim(), offset: String(offset) }, this.controller.signal);
            if (current !== this.revision) {
                return;
            }
            const combined = offset ? [...this.entries, ...result.items] : result.items;
            this.entries = [...new Map(combined.map((entry) => [entry.id, entry])).values()];
            this.nextOffset = result.nextOffset;
            if (!text.trim()) {
                this.recentEntries = this.entries;
                this.recentHasMore = result.hasMore;
            }
        } catch (caught) {
            const error = caught as PickerFailure;
            if (current !== this.revision) {
                return;
            }
            this.searchError =
                error.code === "csrf_invalid"
                    ? this.messages.text("entry.csrf")
                    : this.messages.text("entry.searchError");
        } finally {
            if (current === this.revision) {
                this.loading = false;
                this.refresh();
            }
        }
    }
    /**
     * Resolve the saved entry independently of the current search.
     *
     * @returns Completion of the current saved-ID lookup attempt, including handled failures.
     *
     * @remarks
     * A confirmed missing entry invalidates the selection. A temporary lookup failure is reported as a warning
     * rather than a confirmed missing entry. A later selection supersedes this lookup.
     */
    async hydrateSelection() {
        const current = ++this.selectionRevision;
        const id = this.selectedId();
        this.savedEntry = null;
        this.selectionUnavailable = false;
        this.selectionWarning = "";
        this.entries = [];
        this.close();
        if (!id || this.configError) {
            return;
        }
        try {
            const result = await this.requestItems({ entryId: id });
            if (current !== this.selectionRevision) {
                return;
            }
            this.savedEntry = result.items.find((entry) => entry.id === id) || null;
            this.selectionUnavailable = !this.savedEntry;
            this.selectionWarning = this.savedEntry ? "" : this.messages.text("entry.unavailable");
        } catch (caught) {
            const error = caught as PickerFailure;
            if (current !== this.selectionRevision) {
                return;
            }
            // A transient lookup failure must not erase or invalidate saved content.
            if (error.code === "csrf_invalid") {
                this.selectionWarning = this.messages.text("entry.lookupCsrf");
            } else {
                this.selectionWarning = this.messages.text(
                    error.httpStatus === 403 ? "entry.lookupDenied" : "entry.lookupError",
                );
            }
        }
        if (!this.expanded) {
            this.inputText = this.selectedLabel();
        }
        this.refresh();
    }
    /**
     * Make entry choices available for the administrator to browse.
     *
     * @remarks
     * Disabled or misconfigured editors remain closed. Opening offers recent entries without changing the saved
     * value.
     */
    open() {
        if (this.disabled || this.configError || this.expanded) {
            return;
        }
        this.expanded = true;
        this.query = "";
        this.entries = this.recentEntries || [];
        this.nextOffset = null;
        this.search("");
    }
    /**
     * Determine whether the current entry selection satisfies the field contract.
     *
     * @returns True for an optional empty selection or an ID not confirmed unavailable.
     *
     * @remarks
     * An optional empty selection is valid. Pending hydration and transient lookup failures do not invalidate an
     * existing ID. Initialization failure prevents editing separately from selection validity.
     */
    validity() {
        const id = this.selectedId();
        return (!this.required && !id) || Boolean(id && !this.selectionUnavailable);
    }
    /**
     * Report the current entry validity to Page Designer.
     *
     * @remarks
     * This does not publish a changed authored value.
     */
    validate() {
        emit({ type: "sfcc:valid", payload: this.validity() });
        this.requestUpdate();
    }
    /**
     * Bring the combobox presentation and host validity into agreement with current state.
     */
    refresh() {
        if (this.disabled || this.configError) {
            this.expanded = false;
        }
        // Result changes must not let an old keyboard index activate a different choice.
        this.activeIndex = -1;
        this.validate();
    }
    /**
     * Dismiss the entry choices and restore the saved selection’s display.
     *
     * @remarks
     * Uncommitted search text is discarded rather than saved as an entry value.
     */
    close() {
        this.cancelSearch();
        this.expanded = false;
        this.query = "";
        this.activeIndex = -1;
        this.inputText = this.selectedLabel();
        this.refresh();
    }
    /**
     * Choose which combobox action keyboard navigation highlights.
     *
     * @param index - Index into the current choices list; negative values mean no highlighted option.
     *
     * @remarks
     * Highlighting does not commit a selection.
     */
    setActive(index: number) {
        this.activeIndex = index;
    }
    /**
     * Provide the template for a selectable combobox action.
     *
     * @param entry - Entry, clear action or pagination action in choices.
     *
     * @param index - Shared rendered and keyboard-navigation index.
     *
     * @returns A template for the action at the supplied navigation index.
     */
    option(entry: EntryChoice, index: number) {
        return html`<div
            id=${`contentful-option-${index}`}
            class=${`contentful-entry-option${index === this.activeIndex ? " contentful-entry-option_active" : ""}`}
            role="option"
            aria-selected=${String(index === this.activeIndex)}
            @click=${() => this.choose(index)}
            >${entry.label}</div
        >`;
    }
    /**
     * Arrange current entries into their display order.
     *
     * @returns A newly sorted array, leaving the provider-order results and recent cache unchanged.
     */
    visibleEntries() {
        return this.entries.toSorted(
            (left, right) =>
                this.compareNames(this.contentTypeLabel(left.contentType), this.contentTypeLabel(right.contentType)) ||
                left.contentType.localeCompare(right.contentType) ||
                this.compareNames(left.label, right.label) ||
                left.id.localeCompare(right.id),
        );
    }
    /**
     * Expose the actions available to combobox navigation.
     *
     * @returns An empty list when closed; otherwise clear, sorted entry and eligible load-more rows in keyboard
     * order.
     *
     * @remarks
     * The list is empty while closed. Clear and pagination actions are included only when available, and neither
     * is an entry summary.
     */
    get choices(): EntryChoice[] {
        if (!this.expanded) {
            return [];
        }
        return [
            ...(this.selectedId() ? [{ id: "", label: this.messages.text("entry.clear") }] : []),
            ...this.visibleEntries(),
            ...(this.nextOffset !== null && !this.loading
                ? [{ label: this.messages.text("entry.more"), loadMore: true as const }]
                : []),
        ];
    }
    /**
     * Provide Lit with the entry combobox template.
     *
     * @returns The combobox, grouped listbox and status template for Lit to render.
     */
    render() {
        const blocked = this.disabled || Boolean(this.configError);
        const visible = this.visibleEntries();
        const groups = new Map<string, EntrySummary[]>();
        for (const entry of visible) {
            if (!groups.has(entry.contentType)) {
                groups.set(entry.contentType, []);
            }
            groups.get(entry.contentType)!.push(entry);
        }
        const error = this.configError || this.searchError || this.selectionWarning;
        let status = this.messages.text("entry.prompt");
        if (error) {
            status = error;
        } else if (this.loading) {
            status = this.messages.text("entry.searching");
        } else if (this.expanded && this.query) {
            status = this.messages.count(
                this.nextOffset !== null ? "entry.matchesMore" : "entry.matches",
                visible.length,
            );
        } else if (this.expanded && this.recentEntries) {
            status = this.messages.count(this.recentHasMore ? "entry.recentMore" : "entry.recent", visible.length);
        }
        return html`<div class="slds-form-element"
            ><div class="contentful-entry-header"
                ><label class="slds-form-element__label contentful-entry-label_assistive" for="contentful-entry"
                    >${this.messages.text("entry.label")}</label
                ><p
                    id="contentful-status"
                    class=${`slds-form-element__help${error ? " contentful-entry-status_error" : ""}`}
                    role="status"
                    aria-live="polite"
                    >${status}</p
                ></div
            ><div class="slds-form-element__control"
                ><div class="contentful-entry-input"
                    ><input
                        id="contentful-entry"
                        class="slds-input"
                        type="text"
                        role="combobox"
                        autocomplete="off"
                        aria-autocomplete="list"
                        aria-haspopup="listbox"
                        aria-controls="contentful-options"
                        aria-describedby="contentful-status"
                        aria-required=${String(this.required)}
                        aria-expanded=${String(this.expanded)}
                        aria-busy=${String(this.loading)}
                        aria-invalid=${String(!this.validity())}
                        aria-activedescendant=${this.activeIndex < 0 ? nothing : `contentful-option-${this.activeIndex}`}
                        ?disabled=${blocked}
                        placeholder=${this.messages.text("entry.placeholder")}
                        .value=${this.inputText}
                        @focus=${this.onFocus}
                        @click=${this.open}
                        @input=${this.onInput}
                        @blur=${this.onBlur}
                        @keydown=${this.onKey} /><span
                        class="contentful-entry-indicator"
                        aria-hidden="true"
                    ></span></div
                ><div
                    id="contentful-options"
                    class="contentful-entry-options"
                    role="listbox"
                    ?hidden=${!this.expanded}
                    popover=${this.anchoredPopover ? "manual" : nothing}
                    aria-label=${this.messages.text("entry.choices")}
                    @mousedown=${this.onMouseDown}
                    >${
                        this.expanded
                            ? html`${this.selectedId() ? this.option({ id: "", label: this.messages.text("entry.clear") }, 0) : nothing}${Array.from(
                                  groups,
                                  ([type, group]) => {
                                      const heading = `contentful-group-${visible.indexOf(group[0]) + Number(Boolean(this.selectedId()))}`;
                                      return html`<div role="group" aria-labelledby=${heading}
                                          ><div id=${heading} class="contentful-entry-group-label"
                                              >${this.contentTypeLabel(type)}</div
                                          >${group.map((entry) => this.option(entry, visible.indexOf(entry) + Number(Boolean(this.selectedId()))))}</div
                                      >`;
                                  },
                              )}${this.nextOffset !== null && !this.loading ? this.option({ label: this.messages.text("entry.more"), loadMore: true }, visible.length + Number(Boolean(this.selectedId()))) : nothing}${!this.query.trim() && this.recentHasMore && !this.loading ? html`<div class="contentful-entry-empty" role="note">${this.messages.text("entry.overflow")}</div>` : nothing}${!visible.length ? html`<div class="contentful-entry-empty">${this.loading ? this.messages.text("entry.searching") : this.searchError || (this.query.trim().length < 2 ? this.messages.text("entry.hint") : this.messages.text("entry.empty"))}</div>` : nothing}`
                            : nothing
                    }</div
                ></div
            ></div
        >`;
    }
    /**
     * Reconcile browser presentation after Lit updates the combobox.
     */
    updated() {
        if (!this.isConnected) {
            return;
        }
        const listbox = this.querySelector<HTMLElement>("#contentful-options")!;
        document.body.classList.toggle("contentful-entry-open", this.anchoredPopover && this.expanded);
        if (this.anchoredPopover) {
            if (this.expanded) {
                if (!listbox.matches(":popover-open")) {
                    listbox.showPopover();
                }
            } else if (listbox.matches(":popover-open")) {
                listbox.hidePopover();
            }
        }
        if (this.activeIndex >= 0) {
            listbox.querySelectorAll('[role="option"]')[this.activeIndex].scrollIntoView({ block: "nearest" });
        }
    }
    /**
     * Prepare the focused combobox for browsing or a replacement search.
     */
    onFocus() {
        this.open();
        this.querySelector<HTMLInputElement>("input")!.select();
    }
    /**
     * Preserve combobox focus while an option is chosen with a pointer.
     *
     * @param event - Pointer-generated mousedown on the options region.
     */
    onMouseDown(event: MouseEvent) {
        event.preventDefault();
    }
    /**
     * Respond to edits to the entry search text.
     *
     * @param event - Native input event, including IME composition state.
     *
     * @remarks
     * Typing changes the search draft, not the authored selection. IME composition is left uninterrupted.
     */
    onInput(event: InputEvent) {
        this.inputText = (event.target as HTMLInputElement).value;
        this.query = this.inputText;
        this.expanded = true;
        this.cancelSearch();
        this.searchError = "";
        this.entries = [];
        this.nextOffset = null;
        this.refresh();
        // Intermediate IME text is not a completed search query.
        if (!this.disabled && !event.isComposing) {
            this.timer = setTimeout(() => this.search(this.query), 300);
        }
    }
    /**
     * Finish interaction with the combobox without committing its search draft.
     */
    onBlur() {
        this.close();
        emit({ type: "sfcc:interacted" });
    }
    /**
     * Support keyboard browsing, selection and dismissal of entry choices.
     *
     * @param event - Native combobox keyboard event.
     *
     * @remarks
     * Arrow keys navigate, Enter activates an action, and Escape or Tab dismisses the choices. IME composition
     * retains the browser’s normal keyboard handling.
     */
    onKey(event: KeyboardEvent) {
        if (event.isComposing || this.disabled || this.configError) {
            return;
        }
        if (["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            this.open();
            if (this.choices.length) {
                let nextIndex = this.activeIndex < 0 ? this.choices.length - 1 : Math.max(this.activeIndex - 1, 0);
                if (event.key === "ArrowDown") {
                    nextIndex = Math.min(this.activeIndex + 1, this.choices.length - 1);
                }
                this.setActive(nextIndex);
            }
        } else if (event.key === "Enter" && this.expanded && this.activeIndex >= 0) {
            event.preventDefault();
            this.choose(this.activeIndex);
        } else if (event.key === "Escape" && this.expanded) {
            event.preventDefault();
            this.close();
        } else if (event.key === "Tab") {
            this.close();
        }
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
        super.disconnectedCallback();
        window.removeEventListener("pagehide", this.onPageHide);
        this.dispose();
    }
    /**
     * Stop the editor’s pending work and close its transient presentation.
     *
     * @remarks
     * The saved selection and recent-entry cache remain available if the editor is reused.
     */
    dispose() {
        this.activeIndex = -1;
        this.cancelSearch();
        // Exact-ID hydration has no abort controller; make any eventual result obsolete.
        this.selectionRevision++;
        this.expanded = false;
        document.body.classList.remove("contentful-entry-open");
    }
    /**
     * Connect the entry editor to native Page Designer events.
     *
     * @remarks
     * The host may reinitialize the editor. Each ready event replaces its configuration and selection context.
     */
    initialize() {
        // Native subscriptions have no unsubscribe handle, so register once per instance.
        this.onPageHide = () => this.dispose();
        subscribe("sfcc:ready", (state) => {
            this.config = state.config;
            this.messages = window.ContentfulLocalization.create(this.config);
            document.documentElement.lang = this.messages.locale;
            document.documentElement.dir = this.messages.direction;
            this.contentTypeNames = null;
            this.recentEntries = null;
            this.recentHasMore = false;
            this.transport = window.ContentfulPickerTransport.create<EntrySummary>(this.config);
            this.configError = this.transport.error;
            this.receiveValue(state.value);
            this.required = state.isRequired;
            this.disabled = state.isDisabled;
            this.hydrateSelection();
        });
        subscribe("sfcc:value", (next) => {
            this.receiveValue(next);
            this.hydrateSelection();
        });
        subscribe("sfcc:disabled", (next) => {
            this.disabled = next;
            this.close();
        });
        subscribe("sfcc:required", (next) => {
            this.required = next;
            this.validate();
        });
    }
}
customElements.define("contentful-entry-editor", ContentfulEntryEditor);
document.body.className = "contentful-entry-picker";
document.body.append(document.createElement("contentful-entry-editor"));
