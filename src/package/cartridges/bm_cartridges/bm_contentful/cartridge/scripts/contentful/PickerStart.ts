/**
 * Standalone summary-page adapter; native BM enforces the picker module grant.
 * @output ContentfulManagement : Object
 */
/* exported execute */
var execute: (pdict: dw.system.PipelineDictionary) => number = function execute(pdict) {
    const Resource =
        require("int_contentful/cartridge/scripts/uiResources") as unknown as typeof import("int_contentful/cartridge/scripts/uiResources");
    const site = (
        require("bm_contentful/cartridge/scripts/site") as unknown as typeof import("bm_contentful/cartridge/scripts/site")
    ).getSelectedSite();
    // Split localized placeholders before passing text fragments to ISML.
    const permissionParts = String(Resource.msg("picker.permissions", "contentfulManagement", null)).split("{0}");
    const view: {
        page: string;
        error: string;
        siteId?: string;
        contentModelsUrl?: string;
        permissionParts: string[];
    } = {
        page: "Picker",
        error: "",
        permissionParts,
    };
    pdict.ContentfulManagement = view;
    if (!site) {
        view.error = Resource.msg("error.site", "contentfulManagement", null);
        return PIPELET_NEXT;
    }
    view.siteId = site.getID();
    const preferences = site.getPreferences().getCustom();
    if (preferences.contentfulSpaceId) {
        const appHost =
            preferences.contentfulHost === "cdn.eu.contentful.com" ? "app.eu.contentful.com" : "app.contentful.com";
        const space = encodeURIComponent(preferences.contentfulSpaceId);
        const environment = encodeURIComponent(preferences.contentfulEnvironment || "master");
        view.contentModelsUrl = `https://${appHost}/spaces/${space}/environments/${environment}/content_types`;
    }
    return PIPELET_NEXT;
};
