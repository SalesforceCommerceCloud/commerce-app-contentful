/**
 * Safe entry metadata returned by the app-owned BM lookup endpoint, not a Contentful entry body.
 *
 * @remarks
 * Produced by the governed server lookup. Consumers trust its typed summary shape and render labels as text;
 * hydration and search share this contract.
 */
export interface EntrySummary {
    /** Opaque entry ID persisted in the authored selection. */
    id: string;
    /** Display-field text with an entry-ID fallback, rendered as text. */
    label: string;
    /** Model ID used for grouping independently of its localized display name. */
    contentType: string;
}

/**
 * Safe published-media metadata shared by exact-ID hydration and image/video search results.
 *
 * @remarks
 * Contains presentation-safe metadata, not credentials or full Contentful objects. Image and video endpoints
 * share this shape, but optional image dimensions are not synthesized for videos. URLs are preserved for
 * browser resolution and CSP.
 */
export interface AssetSummary {
    /** Opaque asset ID persisted in the authored selection. */
    id: string;
    /** Human-readable asset title or provider-derived fallback, rendered as text. */
    label: string;
    /** Original provider file URL; browser resolution and CSP govern loading. */
    url: string;
    /** File MIME type used for media presentation and eligible thumbnail transformations. */
    contentType: string;
    /** Provider file name, when supplied, displayed as video metadata. */
    fileName?: string;
    /** Original file size in bytes; absent sizes are omitted from presentation. */
    fileSize?: number;
    /** Image width in pixels when reported; video dimensions are not invented. */
    width?: number;
    /** Image height in pixels when reported; dimensions display only when both are available. */
    height?: number;
}

/**
 * Normalized entry selection; null represents no selection. Raw host events remain unknown until intake.
 *
 * @remarks
 * Incoming host values remain unknown until receiveValue normalizes them. The editor publishes only the
 * entryId object or null, keeping labels and fetched content out of authored attributes.
 */
export type EntryValue = {
    /** Authored entry ID; no label or provider content is persisted alongside it. */
    entryId: string;
} | null;
/**
 * Normalized asset selection; null is an explicit clear, while an empty ID preserves invalid non-null input.
 *
 * @remarks
 * Explicit clear and malformed input must remain distinct for optional-field validity. Only usable asset IDs
 * are published as new values; an empty sentinel is internal validation state.
 */
export type AssetValue = {
    /** Authored asset ID, or an empty sentinel for a malformed incoming selection. */
    assetId: string;
} | null;
/**
 * Keyboard/listbox row: a real or clear selection, or a synthetic pagination action.
 *
 * @remarks
 * loadMore distinguishes pagination from selection. The normal row uses an empty ID for clear; the pagination
 * row never carries or publishes an authored ID.
 */
export type EntryChoice =
    | {
          /** Entry ID, or an empty string for the explicit clear row. */
          id: string;
          /** Text displayed for this selectable row. */
          label: string;
          /** Absent or false for rows that commit a selection. */
          loadMore?: false;
      }
    | {
          /** Localized pagination action text. */
          label: string;
          /** Discriminator for requesting another page instead of committing a value. */
          loadMore: true;
      };

/**
 * Native editor initialization supplied by B2C Commerce; includes endpoint metadata and localization, never API
 * credentials.
 *
 * @remarks
 * Provided by the server initializer through native Page Designer ready events. Endpoint validation belongs to
 * transport creation. Configuration contains only the CSRF parameter name; the session token is fetched afresh
 * for every lookup.
 */
export interface EditorConfig {
    /** Same-origin HTTPS BM lookup endpoint, called with a freshly bootstrapped CSRF token. */
    searchUrl?: string;
    /** Same-origin HTTPS BM endpoint that bootstraps the current browser session token. */
    sessionUrl?: string;
    /** Token parameter metadata; the actual token is obtained for each lookup. */
    csrf?: {
        /** Native CSRF form parameter name expected by the configured endpoint. */
        name: string;
    };
    /** Safe server initialization error that blocks editing when present. */
    error?: string;
    /** Merchant locale used by the shared localization helper. */
    locale?: string;
    /** Request-localized browser message dictionary. */
    localization?: Record<string, string>;
    /** Selects the media search breakout rather than the compact property panel. */
    dialog?: boolean;
    /** Configured media kind; the shared asset editor defaults to image when absent. */
    mediaType?: "image" | "video";
}

/**
 * Request-localized formatting facade supplied by the separately loaded localization helper.
 *
 * @remarks
 * Created once per host initialization from the request-localized dictionary. Formatting never interprets
 * message text as HTML or infers the merchant language from content.
 */
export interface Messages {
    /** Effective locale used for document language, ordering and number formatting. */
    locale: string;
    /** Reading direction applied to the editor document. */
    direction: string;
    /**
     * Look up localized text and substitute literal values.
     *
     * @param key - Dictionary message key; a missing key is returned literally.
     *
     * @param values - Literal replacement values for numbered placeholders.
     *
     * @returns Translated text with each supplied numbered placeholder replaced once per occurrence; missing
     * replacements remain literal.
     */
    text(key: string, ...values: unknown[]): string;
    /**
     * Format a number for display in the editor locale.
     *
     * @param value - Number to format using the effective merchant locale.
     *
     * @param digits - Fixed fractional digits, defaulting to zero.
     *
     * @returns Localized numeric text with matching minimum and maximum fractional precision.
     */
    number(value: number, digits?: number): string;
    /**
     * Choose and format the localized message for a count.
     *
     * @param key - Base message key whose plural-category variants form complete messages.
     *
     * @param value - Count used for both CLDR plural selection and localized numeric substitution.
     *
     * @returns The selected category message, falling back to other when the category is absent.
     */
    count(key: string, value: number): string;
}

/**
 * App-owned lookup response; summary type depends on the configured entry/image/video endpoint.
 *
 * @typeParam T - Safe entry or media summary supplied by the configured BM endpoint.
 *
 * @remarks
 * A bounded recent listing can report hasMore=true with nextOffset=null: that requests a more specific search,
 * not pagination. Browser consumers must not derive a next offset from item count.
 */
export interface PickerResult<T> {
    /** Safe summaries in provider order, also used for exact saved-ID lookup. */
    items: T[];
    /** Next searchable page offset, or null when pagination is unavailable. */
    nextOffset: number | null;
    /** Indicates overflow, including bounded recent listings that offer no next page. */
    hasMore: boolean;
    /** Optional model-ID/name dictionary; missing metadata preserves names cached from earlier responses. */
    contentTypeNames?: Record<string, string>;
}

/**
 * Editor-local browser-session transport; app-owned response shapes are trusted after transport checks.
 *
 * @typeParam T - App-owned summary returned by the configured entry or media endpoint.
 *
 * @remarks
 * Each instance snapshots endpoint configuration, not a session token. The transport checks
 * session/HTTP/JSON/origin behavior and trusts server-produced summary fields.
 */
export interface PickerTransport<T> {
    /** Localized endpoint-configuration error, or an empty string for usable configuration. */
    error: string;
    /**
     * Retrieve app-owned lookup results in the current browser session.
     *
     * @param parameters - Lookup parameters such as entryId, assetId, q or offset, already encoded as strings.
     *
     * @param signal - Optional cancellation signal forwarded to token bootstrap and active XHR.
     *
     * @returns Parsed app-owned items and pagination metadata after transport checks.
     *
     * @throws Rejects on unusable configuration, session bootstrap failure, HTTP/origin/JSON failure, network
     * error or timeout. Cancellation rejects with AbortError.
     */
    request(parameters: Record<string, string>, signal?: AbortSignal): Promise<PickerResult<T>>;
}

/**
 * Safe transport error metadata used to choose localized guidance without exposing upstream payloads.
 *
 * @remarks
 * Editors use code and httpStatus only to select fixed localized guidance. An ordinary 403 does not prove
 * whether the native denial was permission- or CSRF-related; raw server bodies are not exposed.
 */
export interface PickerFailure extends Error {
    /** Fixed failure code, notably csrf_invalid; ordinary 403 responses need not identify the cause. */
    code?: string;
    /** Browser lookup status when available; never substitutes for native authorization enforcement. */
    httpStatus?: number;
}

/**
 * Payloads delivered by native Page Designer subscriptions; authored values are normalized at intake.
 *
 * @remarks
 * Native boolean flags and initialization metadata follow host contracts. Authored values remain unknown at
 * both ready and value events, so each editor validates once before storing typed internal state.
 */
interface HostPayloads {
    /** Initialize or reinitialize the editor for the current native host context. */
    "sfcc:ready": {
        /** Server-produced endpoints and display metadata for this editor instance. */
        config: EditorConfig;
        /** Authored input, deliberately untrusted until the editor normalizes its ID. */
        value: unknown;
        /** Native requiredness, independent of whether the saved entry still exists. */
        isRequired: boolean;
        /** Native editing lock for this editor context. */
        isDisabled: boolean;
    };
    /** Replace the authored value, including native echoes and explicit clears. */
    "sfcc:value": unknown;
    /** Update the host editing lock without replacing the selection. */
    "sfcc:disabled": boolean;
    /** Update whether an empty selection satisfies the native field contract. */
    "sfcc:required": boolean;
}

/**
 * Supported native messages; saved payloads contain identifiers only, never display metadata or credentials.
 *
 * @remarks
 * Property editors publish committed selections; breakout editors stage selections for native Apply/Cancel.
 * Opening a breakout uses the optional completion callback on emit, rather than adding a browser-owned modal
 * lifecycle.
 */
type OutboundEvent =
    | {
          /** Publish the current field validity to the native host. */
          type: "sfcc:valid";
          /** Whether the current selection satisfies the editor's validity rules. */
          payload: boolean;
      }
    | {
          /** Publish a committed property value or stage a native breakout selection. */
          type: "sfcc:value";
          /** Minimal entry/asset selection, or null for an explicit clear. */
          payload:
              | {
                    /** Entry ID selected by the entry combobox. */
                    entryId: string;
                }
              | {
                    /** Asset ID selected by the media editor. */
                    assetId: string;
                }
              | null;
      }
    | {
          /** Notify the host that the administrator interacted with the editor. */
          type: "sfcc:interacted";
      }
    | {
          /** Ask the host to open the registered media breakout. */
          type: "sfcc:breakout";
          /** Native modal identity and localized presentation metadata. */
          payload: {
              /** Breakout definition registered by the image/video editor. */
              id: string;
              /** Use the native modal shell and its Apply/Cancel lifecycle. */
              type: "modal";
              /** Localized dialog title displayed by Page Designer. */
              title: string;
          };
      };

/**
 * Native breakout completion; only a current Apply with a validated asset ID may alter the property.
 *
 * @remarks
 * Cancel may omit value. Apply is a separate host intake boundary: validate the ID and compare the opening
 * selection generation before applying it to the parent property.
 */
interface BreakoutResult {
    /** Native completion event, distinguishing Apply from Cancel. */
    type: string;
    /** Optional selection returned by the host; cancellation need not contain a value. */
    value?: {
        /** Untrusted modal value, validated separately from normal host-value events. */
        assetId?: unknown;
    };
}

declare global {
    /**
     * Browser helpers loaded before the bundled Lit editor scripts.
     *
     * @remarks
     * The editor resource list loads localization and transport before the Lit runtime and component bundles.
     * These declarations describe those browser globals without importing them into the Rhino server compiler
     * scope.
     */
    interface Window {
        /** Request-localized message factory shared by the isolated editor iframes. */
        ContentfulLocalization: {
            /**
             * Provide localized text and numeric formatting for an editor.
             *
             * @param config - Current native editor locale and dictionary, with helper defaults when absent.
             *
             * @returns An editor-local formatter bound to that initialization.
             */
            create(config: EditorConfig): Messages;
        };
        /** Browser-session transport factory with no shared token cache. */
        ContentfulPickerTransport: {
            /**
             * Provide browser-session lookups for an editor.
             *
             * @typeParam T - Summary type expected from the configured lookup endpoint.
             *
             * @param config - Native initialization containing endpoints, CSRF name and safe display/error metadata.
             *
             * @returns An endpoint-scoped transport whose error describes unusable initialization without a lookup.
             */
            create<T>(config: EditorConfig): PickerTransport<T>;
        };
    }
    /**
     * Observe a native Page Designer event.
     *
     * @typeParam K - Supported native event name selecting the corresponding callback payload.
     *
     * @param event - Native Page Designer event to observe.
     *
     * @param callback - Editor-lifetime receiver for the selected event; authored values are normalized by the
     * receiver.
     *
     * @remarks
     * Subscriptions last for the editor’s host lifetime; this API provides no unsubscribe handle.
     */
    function subscribe<K extends keyof HostPayloads>(event: K, callback: (payload: HostPayloads[K]) => void): void;
    /**
     * Notify Page Designer of an editor action or state change.
     *
     * @param event - Supported value, validity, interaction or breakout message.
     *
     * @param callback - Optional asynchronous receiver for a native breakout completion.
     *
     * @remarks
     * A breakout request may receive a later completion callback. For breakout selections, only a current
     * accepted Apply may replace the property value.
     */
    function emit(event: OutboundEvent, callback?: (result: BreakoutResult) => void): void;
}
