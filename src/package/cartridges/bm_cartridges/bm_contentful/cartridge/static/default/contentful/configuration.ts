import { LitElement, html, nothing, repeat, live } from "../experience/editors/contentful/runtime.js";
import type { ConfigurationModel, ConfigurationField, SetupCredential } from "./configuration-contracts";

/**
 * Safe identifier/display-label pair returned by Guided Setup discovery.
 *
 * @remarks
 * Provider IDs are opaque and labels are text. These choices contain discovery metadata, not credentials or
 * authority to write preferences.
 */
interface Choice {
    /** Opaque provider ID submitted back to the server without a local identifier grammar. */
    id: string;
    /** Provider display name, rendered through ordinary Lit text bindings. */
    label: string;
}
/**
 * Delivery API key choice, including the space and environment grants needed for dependent controls.
 *
 * @remarks
 * The browser filters dependent environment choices using these IDs. The server still re-reads and validates
 * the selected key and grants before saving or exporting credentials.
 */
interface KeyChoice extends Choice {
    /** Owning space, sent with the key selection for server-side revalidation. */
    spaceId: string;
    /** Environment or alias IDs permitted by this key. */
    environments: string[];
}
/**
 * Safe discovery metadata for one selected space; contains no API key values or PATs.
 *
 * @remarks
 * Owned by the current selected space and discarded when that selection changes. The browser trusts its
 * app-owned shape but still rejects stale operation results.
 */
interface Discovery {
    /** Eligible Delivery API key choices. */
    keys: KeyChoice[];
    /** Discoverable environment aliases, filtered against the selected key before display. */
    aliases: Choice[];
    /** Discoverable concrete environments, filtered against the selected key before display. */
    environments: Choice[];
}
/**
 * Discriminated result of reconciling with the server-held temporary Guided Setup session.
 *
 * @remarks
 * Disconnected results carry no space list. Reconciliation clears dependent selections in either case; the PAT
 * stays in the server-held temporary session and is never returned in this payload.
 */
type Resume =
    | {
          /** No usable server session remains; dependent choices must be reset. */
          connected: false;
      }
    | {
          /** The server session can discover choices without the browser retaining the PAT. */
          connected: true;
          /** Spaces accessible to the connected account. */
          spaces: Choice[];
      };
/** Identifies the MRT export or individual credential whose copy control owns a notification. */
type CopyKind = "setup" | "credential-delivery" | "credential-preview";
/** Transient discovered key plus the latest automatic native-credential check state. */
type CredentialProgress = SetupCredential & {
    /** Probe state or local checking state; while absent before checking, password presence determines the indicator. */
    state?: string;
    /** Localized probe result or safe failure guidance for the indicator title and accessible label. */
    detail?: string;
};
/**
 * Copy notification for one transient export; null means no active copy notification.
 *
 * @remarks
 * Stores only localized status text and the target export kind. Export revisions prevent pending clipboard
 * operations from recreating the copy notification after cleanup.
 */
type CopyNotification = {
    /** Export whose copy control owns the copy notification popover. */
    kind: CopyKind;
    /** Localized success or manual-copy guidance, never the copied secret. */
    message: string;
} | null;
/** Fixed server failure-code/message-key mapping; raw upstream error text never reaches the page. */
const ERROR_MESSAGES = new Map(
    Object.entries({
        request_denied: "setup.requestDenied",
        site_required: "setup.siteRequired",
        site_changed: "setup.siteChanged",
        setup_expired: "setup.expired",
        credential_invalid: "setup.credentialInvalid",
        management_unauthorized: "setup.managementUnauthorized",
        contentful_busy: "setup.contentfulBusy",
        spaces_denied: "setup.spacesDenied",
        spaces_failed: "setup.spacesFailed",
        options_denied: "setup.optionsDenied",
        options_failed: "setup.optionsFailed",
        space_unavailable: "setup.spaceUnavailable",
        key_unavailable: "setup.keyUnavailable",
        key_failed: "setup.keyFailed",
        save_failed: "setup.saveFailed",
        delivery_not_enabled: "setup.deliveryNotEnabled",
    }),
);

/**
 * One owner for the page's drafts and operations. The temporary PAT stays in its native input/request locals.
 *
 * @remarks
 * Owns manual and guided state in one light-DOM root under the native MenuFrame. Ordinary drafts are
 * non-secret; explicitly requested credential exports are short-lived and synchronously scrubbed on lifecycle
 * changes.
 */
class ContentfulConfiguration extends LitElement {
    /** Lit state registry; declared fields avoid emitted class fields shadowing reactive accessors. */
    static properties = Object.fromEntries(
        [
            "model",
            "busy",
            "connected",
            "spaces",
            "available",
            "spaceId",
            "keyId",
            "environment",
            "finished",
            "setupStatus",
            "setupSnippet",
            "credentials",
            "drafts",
            "copyNotification",
            "manualUnavailable",
            "hasPat",
            "patError",
        ].map((name) => [name, { state: true }]),
    );
    /** Current non-secret server view. */
    declare model: ConfigurationModel;
    /** Whether one manual or guided operation owns the page controls. */
    declare busy: boolean;
    /** Whether the server reports an active temporary Guided Setup session. */
    declare connected: boolean;
    /** Accessible spaces returned by the current temporary setup session. */
    declare spaces: Choice[];
    /** Discovered keys, aliases and environments for the selected space. */
    declare available: Discovery;
    /** Selected Guided Setup space ID; empty until the administrator chooses one. */
    declare spaceId: string;
    /** Selected Delivery API key ID, used to derive its allowed environments. */
    declare keyId: string;
    /** Selected environment or alias ID eligible for the current key. */
    declare environment: string;
    /** Whether Guided Setup has completed a save, preventing a duplicate save for the current selection. */
    declare finished: boolean;
    /** Localized working, success or failure message for Guided Setup. */
    declare setupStatus: string;
    /** Transient administrator-requested Delivery/Preview export; synchronously scrubbed on lifecycle changes. */
    declare setupSnippet: string;
    /** One-response discovered tokens and verification state; cleared with all other exports. */
    declare credentials: CredentialProgress[];
    /** Active popup polling timeout per API; cleared when exports are discarded or the page departs. */
    private credentialTimers = new Map<string, number>();
    /** Unsaved non-secret preference values. */
    declare drafts: Record<string, string | boolean>;
    /** Localized clipboard result for one export, or null when no copy notification is visible. */
    declare copyNotification: CopyNotification;
    /** Blocks manual saving when a completed guided save could not refresh its model and CSRF state. */
    declare manualUnavailable: boolean;
    /** Whether the PAT input passes native required/nonblank validation; the token is never stored in state. */
    declare hasPat: boolean;
    /** Localized PAT validation error shown by the native password control; never contains the token. */
    declare patError: string;
    /** Prevents reconnecting the element from consuming bootstrap data again or overwriting drafts. */
    private initialized = false;
    /** Operation generation used to reject stale responses and obsolete error/finally handlers. */
    private revision = 0;
    /** Export generation invalidating clipboard completions after secret exports are cleared. */
    private exportRevision = 0;
    /** Abort controller owned by the current serialized page operation. */
    private controller?: AbortController;
    /** Timer dismissing the current copy notification; longer when manual copying is needed. */
    private copyNotificationTimer?: number;
    /** Manual section IDs whose disclosure state survives reactive rerenders. */
    private expanded = new Set<string>();
    /**
     * End page interaction and remove its transient secrets.
     */
    private readonly leave = () => {
        this.cancel();
        this.clearExports();
        this.clearPat();
    };
    /**
     * Restore page interaction after the browser shows the document.
     *
     * @param event - Native pageshow event; persisted identifies a back-forward-cache restoration.
     *
     * @remarks
     * A back-forward-cache restoration resumes an eligible temporary setup session without copying credential
     * values into component state.
     */
    private readonly restore = (event: PageTransitionEvent) => {
        this.clearPat();
        if (event.persisted && this.model.csrf) {
            this.resume();
        }
    };
    /**
     * Create the Configuration page with empty interaction state.
     */
    constructor() {
        super();
        this.busy = false;
        this.connected = false;
        this.spaces = [];
        this.available = { keys: [], aliases: [], environments: [] };
        this.spaceId = "";
        this.keyId = "";
        this.environment = "";
        this.finished = false;
        this.setupStatus = "";

        this.setupSnippet = "";
        this.credentials = [];
        this.drafts = {};
        this.copyNotification = null;
        this.manualUnavailable = false;
        this.hasPat = false;
        this.patError = "";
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
     * Decide whether Lit may update the Configuration page.
     *
     * @returns True only while the custom element is attached to a document.
     */
    shouldUpdate() {
        return this.isConnected;
    }
    /**
     * Activate the Configuration page when it is attached to a document.
     *
     * @throws Throws if the required server bootstrap is missing or cannot be parsed as JSON.
     *
     * @remarks
     * The first attachment initializes the page from its server-provided view. Reattachment preserves existing
     * drafts and disclosure state.
     */
    connectedCallback() {
        // Bootstrap is consumed once; reconnecting must not overwrite drafts or re-expose an export.
        if (!this.initialized) {
            const serialized = this.getAttribute("data-initial-model")!;
            this.removeAttribute("data-initial-model");
            this.model = JSON.parse(serialized);
            this.initialized = true;
        }
        super.connectedCallback();
        window.addEventListener("pagehide", this.leave);
        window.addEventListener("pageshow", this.restore);
        this.requestUpdate();
        if (this.model.csrf) {
            this.resume();
        }
    }
    /**
     * Release the page’s document-bound resources and transient secrets when it is detached.
     */
    disconnectedCallback() {
        super.disconnectedCallback();
        window.removeEventListener("pagehide", this.leave);
        window.removeEventListener("pageshow", this.restore);
        this.leave();
    }
    /**
     * Look up localized Configuration page text.
     *
     * @param key - Message key in the server-produced localization dictionary.
     *
     * @returns The translation for the current BM request.
     */
    private t(key: string) {
        return this.model.messages[key];
    }
    /**
     * Provide the template for a decorative BM utility icon.
     *
     * @param name - Utility sprite symbol ID.
     *
     * @param className - CSS classes for the decorative SVG; defaults to cf-icon.
     *
     * @returns A template for a decorative utility icon.
     */
    private icon(name: string, className = "cf-icon") {
        return html`<svg class=${className} aria-hidden="true" focusable="false">
            <use href=${`${this.dataset.icons}#${name}`}></use>
        </svg>`;
    }
    /**
     * Stop the active page operation and release its busy state.
     *
     * @remarks
     * Cancellation does not itself clear the PAT input or exports.
     */
    private cancel() {
        this.controller?.abort();
        // A cancelled operation may finish after a later operation has already started.
        this.revision++;
        this.busy = false;
    }
    /**
     * Remove the temporary PAT from its native input.
     *
     * @remarks
     * Non-secret drafts are preserved; no request is submitted.
     */
    private clearPat() {
        this.querySelectorAll<HTMLInputElement>("[data-setup-pat]").forEach((input) => {
            input.value = "";
        });
        this.hasPat = false;
        this.patError = "";
    }
    /**
     * Clear transient credential exports from component state and the visible page.
     */
    private clearExports() {
        this.exportRevision++;
        this.credentialTimers.forEach((timer) => window.clearTimeout(timer));
        this.credentialTimers.clear();
        this.credentials = [];
        clearTimeout(this.copyNotificationTimer);
        this.copyNotification = null;
        this.setupSnippet = "";
        // Scrub visible text now; Lit releases its previously committed text on a subsequent update.
        this.querySelectorAll("code").forEach((code) => {
            code.textContent = "";
        });
    }
    /**
     * Request a JSON response from a BM endpoint.
     *
     * @typeParam T - Expected app-owned JSON response contract; the generic does not perform runtime schema
     * validation.
     *
     * @param url - BM endpoint URL resolved against the current page and required to be same-origin HTTPS.
     *
     * @param values - Optional encoded form data; when omitted the request uses GET, otherwise POST.
     *
     * @returns The parsed response after HTTP/JSON and current-operation checks.
     *
     * @throws Rejects for an invalid endpoint, fetch/JSON failure, non-success HTTP response or missing JSON
     * content type. Superseded/detached completions reject with AbortError; HTTP failures may carry a fixed code
     * for localized guidance.
     *
     * @remarks
     * Must be used within a run-managed operation. Only same-origin HTTPS endpoints are accepted, and superseded
     * or detached operations cannot return usable results.
     */
    private async request<T>(url: string, values?: URLSearchParams) {
        // Bind completion to the originating operation, not whichever controller is current later.
        const current = this.revision;
        const endpoint = new URL(url, window.location.href);
        if (endpoint.origin !== window.location.origin || endpoint.protocol !== "https:") {
            throw new Error("Invalid endpoint");
        }
        const response = await fetch(endpoint.href, {
            method: values ? "POST" : "GET",
            credentials: "same-origin",
            cache: "no-store",
            redirect: "error",
            headers: {
                "X-Requested-With": "XMLHttpRequest",
                "Content-Type": "application/x-www-form-urlencoded",
                "Cache-Control": "no-store",
            },
            body: values?.toString(),
            signal: this.controller!.signal,
        });
        const json = response.headers.get("Content-Type")?.includes("application/json");
        const result = json ? await response.json() : {};
        if (current !== this.revision || !this.isConnected) {
            throw new DOMException("Request superseded", "AbortError");
        }
        if (!response.ok || !json) {
            throw Object.assign(new Error("Configuration request failed"), {
                code: result?.code || ([401, 403].includes(response.status) ? "request_denied" : ""),
            });
        }
        return result as T;
    }
    /**
     * Obtain a usable Configuration view from the server.
     *
     * @param url - Configuration Data or Save endpoint.
     *
     * @param parameters - Optional manual-save body; omitted when refreshing the current view.
     *
     * @returns A Configuration model suitable for replacing the current view.
     *
     * @throws Rejects for request failure, a non-Configuration response, or a view that could be editable
     * without CSRF.
     *
     * @remarks
     * Editable views require CSRF data. A no-site error view may contain neither fields nor CSRF.
     */
    private async readModel(url: string, parameters?: URLSearchParams) {
        // The server owns field shapes; only distinguish this view and its editability invariant here.
        const value = await this.request<ConfigurationModel | null>(url, parameters);
        if (value?.page !== "Configuration") {
            throw new Error("Configuration model unavailable");
        }
        if (!value.csrf && (!value.error || value.fields.length)) {
            throw new Error("Editable configuration requires CSRF");
        }
        return value;
    }

    /**
     * Submit a Guided Setup action to the server.
     *
     * @typeParam T - Expected app-owned Guided Setup action response.
     *
     * @param action - Server action name such as resume, connect, options, save or cancel.
     *
     * @param values - Additional string-valued action parameters; action and CSRF are supplied here.
     *
     * @returns The parsed action response under the current operation lifecycle.
     *
     * @throws Propagates request rejection, including cancellation and transport failure.
     *
     * @remarks
     * Requires an editable view and an active run-managed operation.
     */
    private post<T>(action: string, values: Record<string, string> = {}) {
        return this.request<T>(
            this.dataset.endpoint!,
            new URLSearchParams({ ...values, action, [this.model.csrf!.name]: this.model.csrf!.token }),
        );
    }
    /**
     * Manage one page operation and present its outcome safely.
     *
     * @param work - Operation to execute with exclusive ownership of page interaction.
     *
     * @param manual - Whether failures belong to the manual form instead of Guided Setup; defaults to false.
     *
     * @returns Completion of the handled operation, or immediate completion when another operation is busy.
     *
     * @remarks
     * Competing calls are ignored rather than queued. Current failures become localized manual or setup
     * guidance; superseded failures do not affect the page. Invalid or rejected PATs return to the disconnected
     * state with field-level feedback; other expired sessions use the section status.
     */
    private async run(work: () => Promise<void>, manual = false) {
        if (this.busy) {
            return;
        }
        const current = ++this.revision;
        this.controller = new AbortController();
        this.busy = true;
        if (!manual) {
            this.setupStatus = this.t("setup.working");
        }
        try {
            await work();
        } catch (caught) {
            if (current !== this.revision || !this.isConnected) {
                return;
            }
            const error = caught as {
                /** Fixed server failure code used only to choose localized guidance. */
                code?: string;
            };
            if (manual) {
                this.model = { ...this.model, saved: false, error: this.t("error.request") };
            } else {
                if (["setup_expired", "management_unauthorized", "credential_invalid"].includes(error.code!)) {
                    this.connection({ connected: false });
                }
                const message = this.t(ERROR_MESSAGES.get(error.code!) || "setup.error");
                if (["credential_invalid", "management_unauthorized"].includes(error.code!)) {
                    this.patError = message;
                    this.setupStatus = "";
                } else {
                    this.setupStatus = message;
                }
            }
        } finally {
            if (current === this.revision) {
                this.busy = false;
            }
        }
    }
    /**
     * Reconcile Guided Setup with the server’s reported session state.
     *
     * @param data - Discriminated server result indicating whether a temporary session and space list remain
     * usable.
     *
     * @remarks
     * Resets dependent choices but does not itself create or destroy a server session.
     */
    private connection(data: Resume) {
        this.clearPat();
        this.connected = data.connected;
        this.spaces = data.connected ? data.spaces : [];
        this.available = { keys: [], aliases: [], environments: [] };
        this.spaceId = "";
        this.keyId = "";
        this.environment = "";
        this.finished = false;
        this.setupStatus = data.connected && !data.spaces.length ? this.t("setup.noSpaces") : "";
    }
    /**
     * Restore Guided Setup from its temporary server session.
     *
     * @returns Completion of the run-managed resume attempt, including handled failures.
     *
     * @remarks
     * Does not require the browser to retain or resubmit the PAT.
     */
    private resume() {
        return this.run(async () => {
            this.connection(await this.post<Resume>("resume"));
        });
    }
    /**
     * Establish a temporary Guided Setup session for the administrator.
     *
     * @returns Completion of the run-managed connection and resume sequence.
     *
     * @remarks
     * Native required/nonblank validation runs before any request. The submitted PAT is not retained in
     * component state. Successful connection makes the account’s accessible spaces available for selection.
     */
    private connect() {
        const input = this.querySelector<HTMLInputElement>("#cf-setup-pat")!;
        if (!input.checkValidity()) {
            this.patError = this.t("setup.patRequired");
            return;
        }
        // Capture only in this request-local flow, then remove the PAT from the visible control.
        const personalAccessToken = input.value;
        input.value = "";
        this.hasPat = false;
        this.patError = "";
        const region = this.querySelector<HTMLSelectElement>("#cf-setup-region")!.value;
        this.clearExports();
        return this.run(async () => {
            await this.post("connect", { personalAccessToken, region });
            this.connection(await this.post<Resume>("resume"));
        });
    }
    /**
     * Load the setup choices for the administrator’s selected space.
     *
     * @param event - Change event from the space select; currentTarget supplies the opaque ID.
     *
     * @returns Completion after clearing dependent choices or discovering the selected space.
     *
     * @remarks
     * Changing or clearing the space invalidates dependent key/environment choices and transient exports.
     */
    private async changeSpace(event: Event) {
        this.cancel();
        this.clearExports();
        this.spaceId = (event.currentTarget as HTMLSelectElement).value;
        this.keyId = "";
        this.environment = "";
        this.available = { keys: [], aliases: [], environments: [] };
        this.setupStatus = "";
        if (!this.spaceId) {
            return;
        }
        await this.run(async () => {
            this.available = await this.post<Discovery>("options", { spaceId: this.spaceId });
            this.setupStatus = this.available.keys.length ? "" : this.t("setup.noKeys");
        });
    }
    /**
     * Identify the selected key in the current space.
     *
     * @returns The chosen key in the current discovery result, or undefined if no current key matches.
     */
    private get selectedKey() {
        return this.available.keys.find((key) => key.id === this.keyId);
    }
    /**
     * Update the eligible setup choices for the selected Delivery API key.
     *
     * @param event - Change event from the Delivery API key select.
     *
     * @remarks
     * A key change clears the prior environment and transient exports.
     */
    private changeKey(event: Event) {
        this.keyId = (event.currentTarget as HTMLSelectElement).value;
        this.environment = "";
        this.clearExports();
        this.setupStatus = this.selectedKey && !this.environmentChoices.length ? this.t("setup.noEnvironments") : "";
    }
    /**
     * Expose the environments and aliases eligible for the selected key.
     *
     * @returns Discovered aliases followed by concrete environments permitted by the selected key.
     */
    private get environmentChoices() {
        const allowed = this.selectedKey?.environments || [];
        return [...this.available.aliases, ...this.available.environments].filter((item) => allowed.includes(item.id));
    }
    /**
     * Validate and save the selected Contentful connection.
     *
     * @returns Completion of the run-managed save and subsequent manual-model refresh.
     *
     * @remarks
     * A successful save provides the explicitly requested credential export and refreshes manual settings while
     * preserving Rendering drafts. If that refresh fails, the save remains successful, the export remains
     * available, and stale manual submission is blocked.
     */
    private saveConnection() {
        this.clearExports();
        return this.run(async () => {
            const current = this.revision;
            const key = this.selectedKey;
            if (!key || !this.environment) {
                return;
            }
            const data = await this.post<{
                /** Explicit administrator-requested export returned only by the successful save action. */
                snippet: string;
                /** Discovered keys and native editor metadata for the administrator's transient handoff. */
                credentials: SetupCredential[];
            }>("save", {
                spaceId: key.spaceId,
                keyId: key.id,
                environment: this.environment,
            });
            this.finished = true;
            this.setupSnippet = data.snippet;
            this.credentials = data.credentials;
            this.setupStatus = "";

            try {
                const fresh = await this.readModel(this.dataset.configurationUrl!);
                this.drafts = Object.fromEntries(
                    Object.entries(this.drafts).filter(([id]) =>
                        this.model.fields.some((field) => field.id === id && field.section === "Rendering"),
                    ),
                );
                this.model = fresh;
                this.clearPat();
                this.manualUnavailable = false;
            } catch (error) {
                if (current !== this.revision || !this.isConnected) {
                    throw error;
                }
                this.manualUnavailable = true;

                this.setupStatus = this.t("setup.refreshFailed");
            }
        });
    }
    /**
     * End the temporary Guided Setup session.
     *
     * @returns Completion of the run-managed cancellation request and local session reset.
     *
     * @remarks
     * Discards the PAT and transient exports without changing native service credentials.
     */
    private cancelSetup() {
        this.clearPat();
        this.clearExports();
        return this.run(async () => {
            await this.post("cancel");
            this.connection({ connected: false });
        });
    }
    /**
     * Record an administrator’s manual preference edit.
     *
     * @param field - Trusted server descriptor identifying the control and its behavior.
     *
     * @param event - Input/change event whose currentTarget is the native preference control.
     *
     * @remarks
     * Non-secret preference edits become drafts.
     */
    private fieldInput(field: ConfigurationField, event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        this.drafts = { ...this.drafts, [field.id]: field.type === "boolean" ? input.checked : input.value };
    }
    /**
     * Save the administrator’s manual configuration changes.
     *
     * @param event - Native submit event for the manual configuration form.
     *
     * @returns Completion of the run-managed manual save.
     *
     * @remarks
     * Successful saves clear drafts; validation failures preserve them.
     */
    private submit(event: SubmitEvent) {
        event.preventDefault();
        // Capture enabled preference controls and CSRF before entering busy state.
        const parameters = new URLSearchParams(
            Array.from(new FormData(event.currentTarget as HTMLFormElement)) as [string, string][],
        );
        this.clearExports();
        this.clearPat();
        return this.run(async () => {
            const fresh = await this.readModel(this.dataset.saveUrl!, parameters);
            this.model = fresh;
            if (fresh.saved) {
                this.drafts = {};
            }
        }, true);
    }
    /**
     * Discard unsaved manual edits and transient secrets.
     *
     * @param event - Native reset event from the manual configuration form.
     *
     * @remarks
     * Restores the current server-provided values rather than saving or fetching configuration.
     */
    private reset(event: Event) {
        // Let live bindings restore native properties; default reset can race Lit's property cache.
        event.preventDefault();
        this.clearExports();
        this.clearPat();
        this.drafts = {};
    }
    /**
     * Help the administrator copy a transient credential export.
     *
     * @param kind - Which explicit export to copy and which copy-notification control to target.
     *
     * @returns Completion after clipboard handling and any current copy-notification render.
     *
     * @remarks
     * If clipboard access fails, selects the text for manual copying. The copy notification is shown only while that export
     * remains current and the page remains attached.
     */
    private async copy(kind: CopyKind) {
        // Clipboard permission/completion may outlive the export that authorized this copy.
        const current = this.exportRevision;
        let token = this.setupSnippet;
        let codeSelector = "#cf-setup-snippet";
        let statusSelector = "#cf-export-copy-status";
        let buttonSelector = "[data-setup-copy]";
        if (kind.startsWith("credential-")) {
            token = this.credentials.find((credential) => kind === `credential-${credential.kind}`)!.token;
            codeSelector = `#cf-${kind}-token`;
            statusSelector = `#cf-${kind}-copy-status`;
            buttonSelector = `#cf-${kind}-copy`;
        }
        let copied = true;
        try {
            await navigator.clipboard.writeText(token);
        } catch {
            copied = false;
        }
        if (current !== this.exportRevision || !this.isConnected) {
            return;
        }
        if (!copied) {
            const code = this.querySelector<HTMLElement>(codeSelector)!;
            code.focus();
            const range = document.createRange();
            range.selectNodeContents(code);
            const selection = window.getSelection()!;
            selection.removeAllRanges();
            selection.addRange(range);
        }
        clearTimeout(this.copyNotificationTimer);
        let message = "setup.copied";
        if (!copied) {
            message = kind.startsWith("credential-") ? "setup.keyCopyFallback" : "setup.copyFallback";
        }
        const notification = { kind, message: this.t(message) };
        this.copyNotification = notification;
        await this.updateComplete;
        if (this.copyNotification !== notification) {
            return;
        }
        const copyNotification = this.querySelector<HTMLElement>(statusSelector)!;
        const button = this.querySelector<HTMLElement>(buttonSelector)!;
        copyNotification.showPopover({ source: button });
        // Removing the notification template also lets the browser close its native popover.
        this.copyNotificationTimer = window.setTimeout(
            () => {
                this.copyNotification = null;
            },
            copied ? 3000 : 8000,
        );
    }
    /**
     * Verify the saved native password using the same governed probe as Status.
     *
     * @param kind - API whose selected-site credential should be checked.
     * @returns Completion of the serialized check, with safe row-level feedback for request failures.
     * @remarks
     * Requires a free operation slot. Popup polling defers checks while busy; export revisions prevent late
     * responses from restoring cleared keys or status rows. No PAT session is required.
     */
    private checkCredential(kind: "delivery" | "preview") {
        const revision = this.exportRevision;
        this.credentials = this.credentials.map((item) =>
            item.kind === kind ? { ...item, state: "checking", detail: "" } : item,
        );
        return this.run(async () => {
            try {
                const result = await this.post<{
                    /** Stable shared Status probe state used to choose the row indicator. */
                    state: string;
                    /** Localized, content-free probe result for the title and accessible label. */
                    detail: string;
                    /** Whether the native credential currently has a password, independent of probe success. */
                    isSet: boolean;
                }>("checkCredential", {
                    kind,
                    expectedSiteId: this.model.siteId!,
                });
                if (revision === this.exportRevision) {
                    this.credentials = this.credentials.map((item) =>
                        item.kind === kind ? { ...item, ...result } : item,
                    );
                    this.model = {
                        ...this.model,
                        credentials: this.model.credentials.map((item) =>
                            item.kind === kind ? { ...item, isSet: result.isSet } : item,
                        ),
                    };
                    this.setupStatus = "";
                }
            } catch (caught) {
                if (revision === this.exportRevision) {
                    // Transport/auth failures belong to this row, not a stale Configured indicator.
                    const error = caught as {
                        /** Fixed server failure code used only to select localized guidance. */
                        code?: string;
                    };
                    const detail = this.t(ERROR_MESSAGES.get(error.code!) || "setup.credentialCheckFailed");
                    this.credentials = this.credentials.map((item) =>
                        item.kind === kind ? { ...item, state: "unavailable", detail } : item,
                    );
                    this.setupStatus = "";
                }
            }
        });
    }
    /**
     * Copy a discovered key and open its native credential editor within the click gesture.
     *
     * @param event - Credential link click whose ordinary navigation is replaced by a popup.
     * @param credential - Current transient discovered key and its server-resolved native editor destination.
     * @remarks
     * Clipboard and popup permissions are independent. Poll only document identity/readiness and closure;
     * subsequent completed documents and closure queue a credential check without inspecting native forms.
     * Export cleanup cancels polling, and reopening replaces the prior watcher for this API.
     */
    private editCredential(event: Event, credential: CredentialProgress) {
        event.preventDefault();
        void this.copy(`credential-${credential.kind}`);
        const popup = window.open(credential.url, `contentful-${credential.kind}`, "popup,width=1000,height=760");
        window.clearTimeout(this.credentialTimers.get(credential.kind));
        if (!popup) {
            this.setupStatus = this.t("setup.popupBlocked");
            return;
        }
        let lastDocument: Document | undefined;
        let pending = false;
        // Poll document identity (including same-URL reloads) and readiness without
        // reading native forms. Ignore about:blank and the initial editor document.
        const poll = () => {
            const closed = popup.closed;
            let loaded = closed;
            if (closed) {
                pending = true;
            } else {
                try {
                    const currentDocument = popup.document;
                    if (currentDocument.URL !== "about:blank") {
                        if (lastDocument && currentDocument !== lastDocument) {
                            pending = true;
                        }
                        lastDocument = currentDocument;
                        loaded = currentDocument.readyState === "complete";
                    }
                } catch {
                    // Login/SSO may temporarily remove same-origin access. Closure
                    // is still observable, and watching resumes when access returns.
                }
            }
            // Coalesce navigations while another page operation owns the request slot.
            if (pending && loaded && !this.busy) {
                pending = false;
                void this.checkCredential(credential.kind);
            }
            if (!closed || pending) {
                this.credentialTimers.set(credential.kind, window.setTimeout(poll, 500));
            } else {
                this.credentialTimers.delete(credential.kind);
            }
        };
        this.credentialTimers.set(credential.kind, window.setTimeout(poll, 500));
    }
    /**
     * Render the transient Delivery/Preview key handoff with native editor links and automatic check feedback.
     *
     * @returns A credential table with per-key copy controls and accessible status indicators.
     * @remarks Uses only explicitly discovered keys; never reads saved native passwords.
     */
    private credentialBlocks() {
        return html`<section aria-labelledby="cf-service-credentials" class="slds-p-top_medium">
            <h3 id="cf-service-credentials" class="cf-subsection-title slds-p-bottom_small"
                >${this.t("setup.serviceCredentials")}</h3
            >
            <p class="cf-description slds-p-bottom_medium">${this.t("setup.credentialHelp")}</p>
            <div class="slds-scrollable_x" role="region" aria-label=${this.t("setup.serviceCredentials")} tabindex="0">
                <table class="cf-credential-table slds-table slds-table_cell-buffer slds-table_bordered">
                    <thead
                        ><tr class="slds-text-title_caps">
                            <th scope="col">${this.t("setup.credential")}</th>
                            <th scope="col">${this.t("setup.apiKey")}</th>
                            <th scope="col">${this.t("status.state")}</th>
                        </tr></thead
                    >
                    <tbody
                        >${repeat(
                            this.credentials,
                            (credential) => credential.kind,
                            (credential) => {
                                const kind: CopyKind = `credential-${credential.kind}`;
                                const state = credential.state || (credential.isSet ? "configured" : "notConfigured");
                                const stateLabel = this.t(
                                    state === "unavailable" ? "setup.credentialError" : `state.${state}`,
                                );
                                const detail =
                                    state === "configured"
                                        ? this.t("setup.credentialConfigured")
                                        : credential.detail || "";
                                const accessibleStatus = detail ? `${stateLabel}: ${detail}` : stateLabel;
                                let tone = "neutral";
                                let symbol = "close";
                                if (state === "configured" || state === "connected") {
                                    tone = "good";
                                    symbol = state === "connected" ? "success" : "key";
                                } else if (state === "unavailable") {
                                    tone = "error";
                                    symbol = "error";
                                } else if (state === "checking") {
                                    symbol = "refresh";
                                }
                                return html`<tr data-credential=${credential.kind}>
                                    <td class="slds-cell-wrap">
                                        ${credential.url ? html`<a href=${credential.url} @click=${(event: Event) => this.editCredential(event, credential)}><strong>${this.t(`mode.${credential.kind}`)}</strong></a>` : html`${this.t(`mode.${credential.kind}`)}<p>${this.t("setup.credentialMissing")}</p>`}
                                    </td>
                                    <td class="slds-cell-wrap"
                                        ><div class="cf-code-block slds-box slds-theme_shade slds-p-around_small">
                                            <code
                                                id=${`cf-${kind}-token`}
                                                class="cf-code-lines"
                                                tabindex="0"
                                                .textContent=${credential.token}
                                            ></code>
                                            <button
                                                id=${`cf-${kind}-copy`}
                                                type="button"
                                                class="slds-button slds-button_icon slds-button_icon-border-filled"
                                                title=${this.t("setup.copyKey")}
                                                aria-label=${this.t("setup.copyKey")}
                                                aria-controls=${`cf-${kind}-copy-status`}
                                                @click=${() => this.copy(kind)}
                                                >${this.icon("copy", "slds-button__icon")}</button
                                            >
                                        </div>
                                        ${this.copyNotification?.kind === kind ? html`<span id=${`cf-${kind}-copy-status`} class="cf-copy-notification slds-p-around_small" popover="auto" role="status">${this.copyNotification.message}</span>` : nothing}
                                    </td>
                                    <td class="slds-cell-wrap"
                                        ><p
                                            role="status"
                                            class=${`cf-status cf-status--${tone}`}
                                            title=${detail}
                                            aria-label=${accessibleStatus}
                                            >${this.icon(symbol)}<span>${stateLabel}</span></p
                                        >
                                    </td>
                                </tr>`;
                            },
                        )}</tbody
                    >
                </table>
            </div>
        </section>`;
    }
    /**
     * Provide the template for a transient credential export and its copy controls.
     *
     * @returns A template for the transient export and its copy controls, hidden while the export is empty.
     *
     * @remarks
     * Only explicitly authorized response data may populate an export; this helper never reads stored
     * credentials.
     */
    private exportBlock() {
        const snippet = this.setupSnippet;
        // Property binding lets clearExports scrub text synchronously without deleting Lit child markers.
        return html`<div ?hidden=${!snippet} data-setup-export class="slds-p-top_medium">
            <h3 id="cf-export-label" class="cf-subsection-title slds-p-bottom_small">${this.t("setup.export")}</h3>
            <p class="cf-description slds-p-bottom_medium" data-export-help>${this.t("setup.exportHelp")}</p>
            <div
                class="cf-code-block slds-box slds-theme_shade slds-p-around_small"
                role="group"
                aria-labelledby="cf-export-label"
            >
                <code id="cf-setup-snippet" class="cf-code-lines" tabindex="0" .textContent=${snippet}></code>
                <button
                    type="button"
                    class="slds-button slds-button_icon slds-button_icon-border-filled"
                    data-setup-copy
                    title=${this.t("setup.copy")}
                    aria-label=${this.t("setup.copy")}
                    aria-controls="cf-export-copy-status"
                    @click=${() => this.copy("setup")}
                    >${this.icon("copy", "slds-button__icon")}</button
                >
            </div>
            ${
                this.copyNotification?.kind === "setup"
                    ? html`<p
                          id="cf-export-copy-status"
                          data-copy-notification
                          data-export-copy-status
                          popover="auto"
                          role="status"
                          aria-live="polite"
                          class="cf-copy-notification slds-p-around_small"
                          >${this.copyNotification.message}</p
                      >`
                    : nothing
            }
        </div>`;
    }
    /**
     * Provide the template for one editable configuration preference.
     *
     * @param field - Trusted descriptor including localized labels, bounds and non-secret preference values.
     *
     * @returns A template for the preference control and its accessible help.
     *
     * @remarks
     * Non-secret drafts override server values.
     */
    private field(field: ConfigurationField) {
        const value = this.drafts[field.id] ?? field.value;
        const blocked = this.busy || this.manualUnavailable;
        const label = html`<label class="slds-form-element__label" for=${field.id} title=${field.help}
            >${field.label}${this.icon("info", "cf-field-help cf-icon")}</label
        >`;
        let input;
        if (field.type === "boolean") {
            input = html`<div class="slds-checkbox"
                ><input
                    type="checkbox"
                    id=${field.id}
                    name=${field.id}
                    value="true"
                    .checked=${live(value === true)}
                    ?disabled=${blocked}
                    aria-describedby=${`${field.id}Description`}
                    @change=${(event: Event) => this.fieldInput(field, event)}
                /><label class="slds-checkbox__label" for=${field.id} title=${field.help}
                    ><span class="slds-checkbox_faux" aria-hidden="true"></span
                    ><span class="slds-form-element__label">${field.label}</span></label
                ></div
            >`;
        } else if (field.type === "number") {
            input = html`${label}<input
                    class="slds-input"
                    type="number"
                    id=${field.id}
                    name=${field.id}
                    .value=${live(String(value))}
                    min=${field.min}
                    max=${field.max}
                    step="1"
                    ?disabled=${blocked}
                    aria-describedby=${`${field.id}Description`}
                    @input=${(event: Event) => this.fieldInput(field, event)}
                />`;
        } else {
            input = html`${label}<input
                    class="slds-input"
                    type="text"
                    id=${field.id}
                    name=${field.id}
                    .value=${live(String(value))}
                    placeholder=${field.id === "contentfulPreviewEditorOrigin" ? this.t("field.contentfulPreviewEditorOrigin.placeholder") : ""}
                    ?disabled=${blocked}
                    aria-describedby=${`${field.id}Description`}
                    @input=${(event: Event) => this.fieldInput(field, event)}
                />`;
        }
        return html`<div class="slds-form-element slds-p-bottom_medium"
            ><div class="slds-form-element__control"
                >${input}<span class="slds-assistive-text" id=${`${field.id}Description`}>${field.help}</span></div
            ></div
        >`;
    }
    /**
     * Render each API's native credential card and host preference controls.
     *
     * @returns Keyed API sections using non-secret metadata from the current Configuration model.
     * @remarks Presence indicators do not initiate connectivity probes or reveal saved passwords.
     */
    private connectionApis() {
        return repeat(
            this.model.credentials,
            (credential) => credential.kind,
            (credential) => {
                const preview = credential.kind === "preview";
                const group = preview ? "Preview API" : "Delivery API";
                const heading = preview ? "PreviewApiHeading" : "DeliveryApiHeading";
                const label = this.t(`credential.${credential.kind}.label`);
                return html`<section class="cf-subsection slds-border_top slds-p-top_medium" aria-labelledby=${heading}>
                    <h3 class="cf-subsection-title slds-p-bottom_medium" id=${heading}
                        >${this.t(preview ? "group.PreviewApi" : "group.DeliveryApi")}</h3
                    >
                    <div class="cf-status-card slds-box slds-m-bottom_medium" data-connected-key=${credential.kind}>
                        <h4 class="cf-card-label"
                            >${credential.url ? html`<a href=${credential.url} target="_blank" rel="noopener noreferrer">${label}<span class="slds-assistive-text">${this.t("link.newTab")}</span></a>` : label}</h4
                        >
                        <p class=${`cf-status ${credential.isSet ? "cf-status--good" : "cf-status--neutral"}`}>
                            ${this.icon(credential.isSet ? "key" : "close")}<span
                                >${this.t(credential.isSet ? "state.configured" : "state.notConfigured")}</span
                            >
                        </p>
                        ${credential.url ? nothing : html`<p class="cf-description slds-p-top_small">${this.t("setup.credentialMissing")}</p>`}
                    </div>
                    ${repeat(
                        this.model.fields.filter((field) => field.group === group),
                        (field) => field.id,
                        (field) => this.field(field),
                    )}
                </section>`;
            },
        );
    }
    /**
     * Provide the template for manually editing site configuration.
     *
     * @returns A template for the CSRF-protected manual configuration form.
     */
    private manual() {
        return html`<form
            class="cf-settings-form slds-form"
            method="post"
            action=${this.dataset.saveUrl}
            autocomplete="off"
            @submit=${this.submit}
            @reset=${this.reset}
        >
            <input type="hidden" name=${this.model.csrf!.name} value=${this.model.csrf!.token} />
            ${repeat(
                this.model.sections,
                (section) => section,
                (section) =>
                    html`<details
                        class="cf-section slds-box slds-m-bottom_large"
                        aria-labelledby=${`${section}Heading`}
                        .open=${this.expanded.has(section)}
                        @toggle=${(event: Event) => {
                            if ((event.currentTarget as HTMLDetailsElement).open) {
                                this.expanded.add(section);
                            } else {
                                this.expanded.delete(section);
                            }
                        }}
                    >
                        <summary class="cf-section-summary" id=${`${section}Heading`}
                            ><h2 class="cf-section-title">${this.t(`section.${section}`)}</h2></summary
                        ><div class="cf-section-fields slds-p-top_medium">
                            ${section === "Connection" ? html`<p class="cf-description slds-p-bottom_medium">${this.t("section.Connection.description")}</p>` : nothing}
                            ${section === "LivePreview" ? html`<p class="cf-description slds-p-bottom_medium">${this.t("previewSecret.description")}</p>` : nothing}
                            ${repeat(
                                this.model.fields.filter((field) => field.section === section && !field.group),
                                (field) => field.id,
                                (field) => this.field(field),
                            )}
                            ${section === "Connection" ? this.connectionApis() : nothing}
                        </div></details
                    >`,
            )}
            <button class="slds-button slds-button_brand" type="submit" ?disabled=${this.busy || this.manualUnavailable}
                >${this.t("configuration.save")}</button
            >
        </form>`;
    }
    /**
     * Provide the select-option templates for a set of setup choices.
     *
     * @param values - Ordered safe identifier/label pairs from discovery.
     *
     * @returns A localized empty option followed by the supplied text-only choices in order.
     */
    private choices(values: Choice[]) {
        return html`<option value="">${this.t("setup.choose")}</option>${repeat(
                values,
                (item) => item.id,
                (item) => html`<option value=${item.id}>${item.label}</option>`,
            )}`;
    }
    /**
     * Provide the template for the Guided Setup workflow.
     *
     * @returns A template for the setup controls, export and live status.
     */
    private guided() {
        const key = this.selectedKey;
        const canSave = !this.busy && !this.finished && Boolean(this.spaceId && key && this.environment);
        // The localized description has one {0} placeholder for the text-only PAT link.
        const [beforePat, afterPat] = this.t("setup.description").split("{0}");
        return html`<section
            id="contentful-guided-setup"
            class="cf-section slds-box slds-m-bottom_large"
            aria-labelledby="GuidedSetupHeading"
            aria-busy=${String(this.busy)}
        >
            <h2 id="GuidedSetupHeading" class="cf-section-title slds-p-bottom_medium"
                >${this.t("setup.title")}
                ${this.finished ? html`<span data-setup-completed class="cf-status cf-status--good" role="status">${this.icon("success")}<span>${this.t("setup.completed")}</span></span>` : nothing}</h2
            >
            ${
                !this.connected && !this.finished
                    ? html`<p class="cf-description slds-p-bottom_medium" data-setup-description
                          >${beforePat}<a
                              href="https://app.contentful.com/account/profile/cma_tokens"
                              target="_blank"
                              rel="noopener noreferrer"
                              >${this.t("setup.personalAccessToken")}<span class="slds-assistive-text"
                                  >${this.t("link.newTab")}</span
                              ></a
                          >${afterPat}</p
                      >`
                    : nothing
            }
            ${this.connected && !this.finished ? html`<p class="cf-description slds-p-bottom_medium" data-setup-selection-help>${this.t("setup.selectionHelp")}</p>` : nothing}
            <div data-setup-connect ?hidden=${this.connected}>
                <div class=${`slds-form-element slds-p-bottom_medium${this.patError ? " slds-has-error" : ""}`}
                    ><label class="slds-form-element__label" for="cf-setup-pat" title=${this.t("setup.patHelp")}
                        >${this.t("setup.pat")}${this.icon("info", "cf-field-help cf-icon")}</label
                    ><div class="slds-form-element__control"
                        ><input
                            class="slds-input"
                            id="cf-setup-pat"
                            data-setup-pat
                            type="password"
                            required
                            pattern=".*\\S.*"
                            autocomplete="off"
                            spellcheck="false"
                            autocapitalize="none"
                            aria-describedby=${this.patError ? "cf-setup-pat-help cf-setup-pat-error" : "cf-setup-pat-help"}
                            aria-invalid=${this.patError ? "true" : nothing}
                            ?disabled=${this.busy}
                            @input=${(event: InputEvent) => {
                                this.hasPat = (event.currentTarget as HTMLInputElement).validity.valid;
                                this.patError = "";
                            }}
                            @change=${(event: Event) => {
                                this.patError = (event.currentTarget as HTMLInputElement).validity.valid
                                    ? ""
                                    : this.t("setup.patRequired");
                            }}
                            @keydown=${(event: KeyboardEvent) => {
                                if (event.key === "Enter" && !this.busy && this.hasPat) {
                                    event.preventDefault();
                                    this.connect();
                                }
                            }}
                        /><span id="cf-setup-pat-help" class="slds-assistive-text">${this.t("setup.patHelp")}</span
                        >${this.patError ? html`<div id="cf-setup-pat-error" data-setup-pat-error class="slds-form-element__help" role="alert">${this.patError}</div>` : nothing}</div
                    ></div
                >
                <div class="slds-form-element slds-p-bottom_medium"
                    ><label class="slds-form-element__label" for="cf-setup-region">${this.t("setup.region")}</label
                    ><div class="slds-form-element__control"
                        ><select class="slds-select" id="cf-setup-region" ?disabled=${this.busy}
                            ><option value="us">US</option
                            ><option value="eu">EU</option></select
                        ></div
                    ></div
                >
            </div>
            <div data-setup-choices ?hidden=${!this.connected || this.finished}>
                <div class="slds-form-element slds-p-bottom_medium"
                    ><label class="slds-form-element__label" for="cf-setup-space">${this.t("setup.space")}</label
                    ><div class="slds-form-element__control"
                        ><select
                            class="slds-select"
                            id="cf-setup-space"
                            required
                            ?disabled=${this.busy || !this.spaces.length}
                            .value=${this.spaceId}
                            @change=${this.changeSpace}
                            >${this.choices(this.spaces)}</select
                        ></div
                    ></div
                >
                <div class="slds-form-element slds-p-bottom_medium"
                    ><label class="slds-form-element__label" for="cf-setup-key">${this.t("setup.apiKey")}</label
                    ><div class="slds-form-element__control"
                        ><select
                            class="slds-select"
                            id="cf-setup-key"
                            required
                            ?disabled=${this.busy || !this.available.keys.length}
                            .value=${this.keyId}
                            @change=${this.changeKey}
                            >${this.choices(this.available.keys)}</select
                        ></div
                    ></div
                >
                <div class="slds-form-element slds-p-bottom_medium"
                    ><label class="slds-form-element__label" for="cf-setup-environment"
                        >${this.t("setup.environment")}</label
                    ><div class="slds-form-element__control"
                        ><select
                            class="slds-select"
                            id="cf-setup-environment"
                            required
                            ?disabled=${this.busy || !this.environmentChoices.length}
                            .value=${this.environment}
                            @change=${(event: Event) => {
                                this.clearExports();
                                this.environment = (event.currentTarget as HTMLSelectElement).value;
                            }}
                            ><option value="">${this.t("setup.choose")}</option
                            >${["aliases", "environments"].map((name) => {
                                const values = this.available[name as "aliases" | "environments"].filter((item) =>
                                    key?.environments.includes(item.id),
                                );
                                return values.length
                                    ? html`<optgroup label=${this.t(`setup.${name}`)}
                                          >${repeat(
                                              values,
                                              (item) => item.id,
                                              (item) => html`<option value=${item.id}>${item.label}</option>`,
                                          )}</optgroup
                                      >`
                                    : nothing;
                            })}</select
                        ></div
                    ></div
                >
            </div>
            ${
                !this.finished
                    ? html`<div>
                          ${this.connected ? html`<button class="slds-button slds-button_brand" type="button" data-setup-save ?disabled=${!canSave} @click=${this.saveConnection}>${this.t("setup.save")}</button>` : html`<button class="slds-button slds-button_brand" type="button" data-setup-connect-button ?disabled=${this.busy || !this.hasPat} @click=${this.connect}>${this.t("setup.connect")}</button>`}
                          ${this.connected || this.hasPat ? html`<button class="slds-button slds-button_neutral" type="button" data-setup-cancel ?disabled=${this.busy} @click=${this.cancelSetup}>${this.t("setup.cancel")}</button>` : nothing}
                      </div>`
                    : nothing
            }
            <div data-setup-status role="status" aria-live="polite"
                >${this.setupStatus ? html`<p class="cf-description slds-p-top_small"><span data-setup-status-text>${this.setupStatus}</span></p>` : nothing}</div
            >
            <div data-setup-next-steps ?hidden=${!this.setupSnippet}>
                <p class="cf-description">${this.t("setup.nextSteps")}</p>
                ${this.credentialBlocks()} ${this.exportBlock()}
            </div>
        </section>`;
    }
    /**
     * Provide Lit with the Configuration page template.
     *
     * @returns The Configuration page template for Lit to render.
     *
     * @remarks
     * The native BM shell owns navigation and platform assets. A view without CSRF displays notices but omits
     * editable setup and manual controls.
     */
    render() {
        return html`<div
            id="contentful-management"
            class="contentful-management slds-p-around_large slds-theme_default"
            aria-busy=${String(this.busy)}
            ><h1 class="cf-page-title slds-text-heading_medium slds-p-bottom_large"
                >${this.t("configuration.title")}</h1
            >
            ${this.model.error ? html`<p class="cf-notice slds-scoped-notification slds-theme_error slds-p-around_small slds-m-bottom_medium" role="alert">${this.icon("error")}${this.model.error}</p>` : nothing}
            ${this.model.saved ? html`<p class="cf-notice slds-scoped-notification slds-theme_success slds-p-around_small slds-m-bottom_medium" role="status">${this.icon("success")}${this.t("configuration.saved")}</p>` : nothing}
            ${this.model.csrf ? html`<p class="cf-description slds-p-bottom_large">${this.t("configuration.description")}</p>${this.guided()}${this.manual()}` : nothing}
        </div>`;
    }
}
customElements.define("contentful-configuration", ContentfulConfiguration);
