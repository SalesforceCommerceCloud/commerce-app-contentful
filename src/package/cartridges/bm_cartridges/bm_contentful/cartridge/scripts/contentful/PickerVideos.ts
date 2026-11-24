/** Standalone Script pipelet: BM authenticates and checks the registered module. */
/* exported execute */
/**
 * Delegate the authenticated Videos action to its POST/CSRF/site-validated JSON helper.
 * Return PIPELET_NEXT so the pipeline's stop-node delivers the written response.
 * This Script pipelet runs without CommonJS module/exports globals.
 */
var execute: (pdict: dw.system.PipelineDictionary) => number = function execute(pdict) {
    (
        require("bm_contentful/cartridge/scripts/picker") as unknown as typeof import("bm_contentful/cartridge/scripts/picker")
    ).videos(request, response);
    return PIPELET_NEXT;
};
