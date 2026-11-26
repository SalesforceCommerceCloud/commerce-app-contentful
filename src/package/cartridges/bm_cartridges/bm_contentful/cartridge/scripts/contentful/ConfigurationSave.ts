/**
 * Save authorized configuration changes and return a fresh non-secret JSON model.
 * Native BM routing enforces the module grant; this action owns POST/CSRF checks.
 * @output ContentfulManagement : Object
 */
/* exported execute */
var execute: (pdict: dw.system.PipelineDictionary) => number = function execute(pdict) {
    const Resource =
        require("int_contentful/cartridge/scripts/uiResources") as unknown as typeof import("int_contentful/cartridge/scripts/uiResources");
    const CSRFProtection = require("dw/web/CSRFProtection") as unknown as typeof import("dw/web/CSRFProtection");
    const configuration =
        require("bm_contentful/cartridge/scripts/configuration") as unknown as typeof import("bm_contentful/cartridge/scripts/configuration");
    const preferences =
        require("bm_contentful/cartridge/scripts/preferences") as unknown as typeof import("bm_contentful/cartridge/scripts/preferences");
    const diagnostics =
        require("int_contentful/cartridge/scripts/diagnostics") as unknown as typeof import("int_contentful/cartridge/scripts/diagnostics");
    const site = (
        require("bm_contentful/cartridge/scripts/site") as unknown as typeof import("bm_contentful/cartridge/scripts/site")
    ).getSelectedSite();
    let errorMessage = "";
    let saved = false;
    if (site) {
        if (request.httpMethod !== "POST" || !CSRFProtection.validateRequest()) {
            errorMessage = Resource.msg("error.request", "contentfulManagement", null);
        } else {
            let values;
            try {
                values = configuration.parseSubmission(request.httpParameterMap);
            } catch (error) {
                diagnostics.log("warn", "management.configuration_input_invalid", {
                    errorType: diagnostics.errorType(error),
                });
                // The parser throws only fixed, localized validation messages.
                errorMessage = error.message;
            }
            if (values) {
                try {
                    preferences.writePreferences(site, values);
                    saved = true;
                } catch (error) {
                    diagnostics.log("warn", "management.configuration_write_failed", {
                        errorType: diagnostics.errorType(error),
                    });
                    errorMessage = Resource.msg("error.save", "contentfulManagement", null);
                }
            }
        }
    }
    const view = configuration.view(site);
    if (errorMessage) {
        view.error = errorMessage;
    }
    view.saved = saved;
    pdict.ContentfulManagement = view;
    configuration.respond(view, response);
    return PIPELET_NEXT;
};
