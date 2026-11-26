/** Read a fresh, non-secret Configuration model under the native site-specific module grant.
 * @output ContentfulManagement : Object
 */
/* exported execute */
var execute: (pdict: dw.system.PipelineDictionary) => number = function execute(pdict) {
    const configuration =
        require("bm_contentful/cartridge/scripts/configuration") as unknown as typeof import("bm_contentful/cartridge/scripts/configuration");
    pdict.ContentfulManagement = { csrf: null };
    if (
        !session.userAuthenticated ||
        request.httpMethod !== "GET" ||
        request.httpHeaders.get("x-requested-with") !== "XMLHttpRequest"
    ) {
        response.setStatus(403);
    } else {
        const site = (
            require("bm_contentful/cartridge/scripts/site") as unknown as typeof import("bm_contentful/cartridge/scripts/site")
        ).getSelectedSite();
        pdict.ContentfulManagement = configuration.view(site);
        if (!site) {
            response.setStatus(400);
        }
    }
    configuration.respond(pdict.ContentfulManagement, response);
    return PIPELET_NEXT;
};
