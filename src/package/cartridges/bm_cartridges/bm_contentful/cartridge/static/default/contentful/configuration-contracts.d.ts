/**
 * Shared server/browser descriptor for one BM site preference and its native form behavior.
 *
 * @remarks
 * The descriptor drives both server submission parsing and browser controls. Numeric limits enforce
 * operational bounds; all preference values are non-secret.
 */
export interface ConfigurationSetting {
    /** Site-preference ID and corresponding manual form parameter name. */
    id: string;
    /** Native control kind for a non-secret preference. */
    type: "text" | "number" | "boolean";
    /** Display value when a preference is unset; false and zero remain meaningful values. */
    fallback?: string | number | boolean;
    /** Manual disclosure section that owns the preference. */
    section: "Connection" | "LivePreview" | "Rendering";
    /** Optional API subsection ID for Delivery or Preview settings. */
    group?: string;
    /** Inclusive lower bound for numeric submissions and the native number control. */
    min?: number;
    /** Inclusive upper bound for numeric submissions and the native number control. */
    max?: number;
}
/**
 * Request-localized field descriptor with a non-secret value.
 *
 * @remarks
 * Built from the shared setting descriptor and request-localized messages, preserving meaningful false and zero values.
 */
export interface ConfigurationField extends ConfigurationSetting {
    /** Translated field label rendered as text. */
    label: string;
    /** Translated description used for accessible help and the native label hint. */
    help: string;
    /** Non-secret display value. */
    value?: string | number | boolean;
}
/**
 * Configuration page/Data/Save view shared across server and browser compiler scopes without runtime imports.
 *
 * @remarks
 * The same contract is used for initial element-owned JSON, fresh Data responses and Save responses across
 * separate server/browser TypeScript environments. Configuration models contain only non-secret values.
 */
export interface ConfigurationModel {
    /** Discriminator distinguishing this view from native errors and other BM responses. */
    page: "Configuration";
    /** Ordered safe descriptors; empty when no selected site can be configured. */
    fields: ConfigurationField[];
    /** Ordered manual disclosure section IDs. */
    sections: string[];
    /** Messages translated for the current BM request, never cached at module scope. */
    messages: Record<string, string>;
    /** Safe localized page/submission error, or an empty string. */
    error: string;
    /** Whether this response follows a successful manual save. */
    saved: boolean;
    /** Fresh native CSRF data required by editable views; absent on the no-site error view. */
    csrf?: {
        /** Native form parameter name. */
        name: string;
        /** Session-bound token submitted to the server, never persisted by the browser. */
        token: string;
    };
    /** Selected merchant site for display and form context; server site resolution remains authoritative. */
    siteId?: string;
    /** Native edit links and presence only; never saved tokens. */
    credentials: CredentialTarget[];
}

/** Credential editor metadata for one selected site; contains no password or API key. */
export interface CredentialTarget {
    /** API whose site-specific native credential this destination edits. */
    kind: "delivery" | "preview";
    /** Whether the native credential has a password; does not establish connectivity. */
    isSet: boolean;
    /** Native BM credential editor URL, or an empty string when the credential is unavailable. */
    url: string;
}
/** Transient secret export containing a discovered API key; never populated from saved credential passwords. */
export interface SetupCredential extends CredentialTarget {
    /** Newly discovered API key, held only for the explicit copy/editor handoff and cleared on page departure. */
    token: string;
}
