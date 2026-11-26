/** Standalone BM Script pipelet; native Configuration permission precedes POST/CSRF checks. */
/* exported execute */
var execute: (pdict: dw.system.PipelineDictionary) => number = function execute(pdict) {
    (
        require("bm_contentful/cartridge/scripts/guidedSetup") as unknown as typeof import("bm_contentful/cartridge/scripts/guidedSetup")
    ).execute(request, response, session);
    return PIPELET_NEXT;
};
