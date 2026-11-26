"use strict";

import credentials = require("int_contentful/cartridge/scripts/services/credentials");
import URLUtils = require("dw/web/URLUtils");
import previewSettings = require("int_contentful/cartridge/scripts/previewSettings");
import Resource = require("int_contentful/cartridge/scripts/uiResources");
import CSRFProtection = require("dw/web/CSRFProtection");

import type ConfigurationContracts = require("../static/default/contentful/configuration-contracts");
type ConfigurationModel = ConfigurationContracts.ConfigurationModel;
type ConfigurationField = ConfigurationContracts.ConfigurationField;
type ConfigurationSetting = ConfigurationContracts.ConfigurationSetting;

const MESSAGE_KEYS = [
    "setup.credentialHelp",
    "setup.credentialMissing",
    "setup.credentialCheckFailed",
    "state.checking",
    "setup.popupBlocked",

    "configuration.description",
    "configuration.save",
    "configuration.saved",
    "configuration.title",
    "error.request",
    "field.contentfulPreviewEditorOrigin.placeholder",
    "group.DeliveryApi",
    "group.PreviewApi",
    "credential.delivery.label",
    "credential.preview.label",
    "state.configured",
    "state.notConfigured",
    "link.newTab",
    "previewSecret.description",
    "section.Connection",
    "section.Connection.description",
    "section.LivePreview",
    "section.Rendering",
    "setup.aliases",
    "setup.cancel",
    "setup.choose",
    "setup.connect",
    "setup.contentfulBusy",
    "setup.copied",
    "setup.copy",
    "setup.copyKey",
    "setup.keyCopyFallback",
    "setup.copyFallback",
    "setup.credentialInvalid",
    "setup.deliveryNotEnabled",
    "setup.description",
    "setup.selectionHelp",
    "setup.environment",
    "setup.environments",
    "setup.error",
    "setup.expired",
    "setup.export",
    "setup.exportHelp",
    "setup.keyFailed",
    "setup.keyUnavailable",
    "setup.managementUnauthorized",
    "setup.noEnvironments",
    "setup.noKeys",
    "setup.noSpaces",
    "setup.optionsDenied",
    "setup.optionsFailed",
    "setup.pat",
    "setup.patHelp",
    "setup.patRequired",
    "setup.refreshFailed",
    "setup.region",
    "setup.requestDenied",
    "setup.save",
    "setup.saveFailed",
    "setup.completed",
    "setup.credentialConfigured",
    "setup.siteRequired",
    "setup.siteChanged",
    "setup.space",
    "setup.spaceUnavailable",
    "setup.spacesDenied",
    "setup.spacesFailed",
    "setup.title",
    "setup.personalAccessToken",
    "setup.nextSteps",
    "setup.serviceCredentials",
    "setup.credential",
    "setup.apiKey",
    "mode.delivery",
    "mode.preview",
    "status.state",
    "state.connected",
    "setup.credentialError",
    "setup.working",
];

// Keep this descriptor synchronized with SitePreferences metadata and the CAP settings.
// Configuration contains only non-secret preferences; credentials are managed natively.
const SETTINGS: ConfigurationSetting[] = [
    {
        id: "contentfulSpaceId",
        type: "text",
        fallback: "",
        section: "Connection",
    },
    {
        id: "contentfulEnvironment",
        type: "text",
        fallback: "master",
        section: "Connection",
    },
    {
        id: "contentfulHost",
        group: "Delivery API",
        type: "text",
        fallback: "cdn.contentful.com",
        section: "Connection",
    },
    {
        id: "contentfulPreviewHost",
        group: "Preview API",
        type: "text",
        fallback: "",
        section: "Connection",
    },
    {
        id: "contentfulFetchRetries",
        type: "number",
        fallback: 2,
        min: 0,
        max: 3,
        section: "Rendering",
    },
    {
        id: "contentfulFetchTimeoutMs",
        type: "number",
        fallback: 4000,
        min: 1,
        max: 30000,
        section: "Rendering",
    },
    {
        id: "contentfulPreviewInspector",
        type: "boolean",
        fallback: false,
        section: "LivePreview",
    },
    {
        id: "contentfulPreviewEditorOrigin",
        type: "text",
        fallback: "",
        section: "LivePreview",
    },
    {
        id: "contentfulReferenceDepth",
        type: "number",
        fallback: 3,
        min: 0,
        max: 10,
        section: "Rendering",
    },
];

/** Read a submitted form value without changing its stored preference identifier. */
function parameter(parameters: dw.web.HttpParameterMap, key: string) {
    return parameters.get(key).getStringValue("");
}
/** Resolve field labels/help for this BM request and expose non-secret values. */
function formValues(preferences) {
    return SETTINGS.map((setting) => {
        const field: ConfigurationField = {
            id: setting.id,
            label: Resource.msg(`field.${setting.id}.label`, "contentfulManagement", null),
            help: Resource.msg(`field.${setting.id}.help`, "contentfulManagement", null),
            type: setting.type,
            section: setting.section,
            group: setting.group,
            min: setting.min,
            max: setting.max,
        };
        const value = preferences[setting.id];
        // Preserve authored zero, false and empty strings; only missing values use defaults.
        field.value = value ?? setting.fallback;
        return field;
    });
}
/** Validate authored settings with localized errors; return only permitted preference updates. */
function parseSubmission(parameters: dw.web.HttpParameterMap) {
    const values: Record<string, string | number | boolean> = {};
    SETTINGS.forEach((setting) => {
        const input = parameter(parameters, setting.id);
        if (setting.type === "boolean") {
            if (input !== "" && input !== "true" && input !== "false") {
                throw new Error(Resource.msg("validation.boolean", "contentfulManagement", null));
            }
            values[setting.id] = input === "true";
        } else if (setting.type === "number") {
            const value = Number(input === "" ? setting.fallback : input);
            // Bound reference expansion, retries and timeout cost; browser constraints are bypassable.
            if (!Number.isInteger(value) || value < setting.min || value > setting.max) {
                throw new Error(
                    Resource.msgf(
                        "validation.integer",
                        "contentfulManagement",
                        null,
                        Resource.msg(`field.${setting.id}.label`, "contentfulManagement", null)
                    )
                );
            }
            values[setting.id] = value;
        } else {
            values[setting.id] = input;
        }
    });
    // IDs remain opaque here; outbound callers encode each URL path segment.
    values.contentfulEnvironment = values.contentfulEnvironment || "master";
    values.contentfulHost = values.contentfulHost || "cdn.contentful.com";
    try {
        previewSettings.resolve(values);
    } catch (error) {
        error.message = Resource.msg("validation.editorOrigin", "contentfulManagement", null);
        throw error;
    }
    return values;
}
/**
 * Resolve native credential editor metadata without exporting saved passwords.
 *
 * @param site - Trusted BM-selected merchant site whose installed credential pair is resolved.
 * @returns Delivery and Preview destinations with password-presence flags; missing credentials have empty URLs.
 * @remarks Presence is independent of connectivity. Native Services permissions govern access to the editor.
 */
function credentialTargets(site: dw.system.Site): ConfigurationContracts.CredentialTarget[] {
    return (["delivery", "preview"] as const).map((kind) => {
        const credential = credentials.get(site, kind);
        return {
            kind,
            isSet: Boolean(credential?.getPassword()),
            url: credential
                ? URLUtils.https(
                      "ServiceCredential-DisplayDetails",
                      "ServiceCredentialUUID",
                      credential.getUUID()
                  ).toString()
                : "",
        };
    });
}
/** Build fresh configuration fields and CSRF data without exposing stored credentials. */
function view(site: dw.system.Site | null) {
    const result: ConfigurationModel = {
        page: "Configuration",
        messages: {},
        fields: [],
        credentials: [],
        sections: ["Connection", "LivePreview", "Rendering"],
        error: "",
        saved: false,
    };
    MESSAGE_KEYS.forEach((key) => {
        result.messages[key] = Resource.msg(key, "contentfulManagement", null);
    });
    if (!site) {
        result.error = Resource.msg("error.site", "contentfulManagement", null);
        return result;
    }
    result.siteId = site.getID();
    result.credentials = credentialTargets(site);
    result.fields = formValues(site.getPreferences().getCustom());
    result.csrf = { name: CSRFProtection.getTokenName(), token: CSRFProtection.generateToken() };
    return result;
}
/** Send only this action's authorized view; the native pipeline must stop after JSON output. */
function respond(model: unknown, response: dw.system.Response) {
    response.setExpires(0);
    response.setContentType("application/json; charset=UTF-8");
    response.getWriter().print(JSON.stringify(model));
}
export = { credentialTargets, SETTINGS, formValues, parseSubmission, view, respond };
