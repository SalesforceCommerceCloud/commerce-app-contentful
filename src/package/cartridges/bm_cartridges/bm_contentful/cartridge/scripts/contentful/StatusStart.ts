/**
 * Build status using independent Delivery and Preview probes for BM's selected site.
 * @output ContentfulManagement : Object
 */
/* exported execute */
var execute: (pdict: dw.system.PipelineDictionary) => number = function execute(pdict) {
    const Resource =
        require("int_contentful/cartridge/scripts/uiResources") as unknown as typeof import("int_contentful/cartridge/scripts/uiResources");
    const site = (
        require("bm_contentful/cartridge/scripts/site") as unknown as typeof import("bm_contentful/cartridge/scripts/site")
    ).getSelectedSite();
    const view: {
        page: string;
        error: string;
        siteId?: string;
        spaceId?: string;
        environment?: string;
        /** Whether the selected site's native Delivery credential has a password; independent of probe success. */
        deliveryKeySet?: boolean;
        /** Whether the selected site's native Preview credential has a password; independent of probe success. */
        previewKeySet?: boolean;
        connections?: { mode: string; state: string; detail: string }[];
    } = { page: "Status", error: "" };
    pdict.ContentfulManagement = view;
    if (!site) {
        view.error = Resource.msg("error.site", "contentfulManagement", null);
        return PIPELET_NEXT;
    }
    const preferences = site.getPreferences().getCustom();
    const status =
        require("bm_contentful/cartridge/scripts/status") as unknown as typeof import("bm_contentful/cartridge/scripts/status");
    view.siteId = site.getID();
    view.spaceId = preferences.contentfulSpaceId || Resource.msg("state.notConfigured", "contentfulManagement", null);
    view.environment = preferences.contentfulEnvironment || "master";
    const service =
        require("int_contentful/cartridge/scripts/services/cdaService") as unknown as typeof import("int_contentful/cartridge/scripts/services/cdaService");
    view.deliveryKeySet = Boolean(service.getConfig({ site }).token);
    view.previewKeySet = Boolean(service.getPreviewConfig({ site }).token);
    view.connections = [status.probe(site, false), status.probe(site, true)];
    return PIPELET_NEXT;
};
