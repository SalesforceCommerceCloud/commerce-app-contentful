/** Standalone Script pipelet: BM authenticates and checks the picker module. */
/* exported execute */
var execute: (pdict: dw.system.PipelineDictionary) => number = function execute(pdict) {
    (
        require("bm_contentful/cartridge/scripts/picker") as unknown as typeof import("bm_contentful/cartridge/scripts/picker")
    ).sessionToken(request, response);
    return PIPELET_NEXT;
};
