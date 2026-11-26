import fs = require("node:fs");
import path = require("node:path");
import vm = require("node:vm");
import { repositoryRoot } from "./environment.cjs";

export interface CartridgeFiles {
    "cartridges/site_cartridges/int_contentful/cartridge/scripts/services/credentials.js": typeof import("site-cartridge/services/credentials");
    "cartridges/site_cartridges/int_contentful/cartridge/scripts/previewSettings.js": typeof import("site-cartridge/previewSettings");
    "cartridges/bm_cartridges/bm_contentful/cartridge/experience/editors/contentful/entryPicker.js": typeof import("bm-cartridge/cartridge/experience/editors/contentful/entryPicker");
    "cartridges/site_cartridges/int_contentful/cartridge/scripts/services/cdaService.js": typeof import("site-cartridge/services/cdaService");
    "cartridges/site_cartridges/int_contentful/cartridge/scripts/hooks/checkConnectionHealth.js": typeof import("site-cartridge/hooks/checkConnectionHealth");
    "cartridges/site_cartridges/int_contentful/cartridge/scripts/diagnostics.js": typeof import("site-cartridge/diagnostics");
    "cartridges/bm_cartridges/bm_contentful/cartridge/scripts/picker.js": typeof import("cartridge/picker");
    "cartridges/bm_cartridges/bm_contentful/cartridge/scripts/guidedSetup.js": typeof import("cartridge/guidedSetup");
}
/** Modules run as emitted JS; this assertion is the VM's dynamic export boundary. */
export function loadModule<K extends keyof CartridgeFiles>(
    file: K,
    globals: Record<string, unknown> = {},
    mocks: Record<string, unknown> = {},
): CartridgeFiles[K] {
    const module = { exports: {} };
    vm.runInNewContext(
        fs.readFileSync(path.join(repositoryRoot, "dist/package", file), "utf8"),
        {
            module,
            exports: module.exports,
            ...globals,
            require(id: string) {
                if (Object.hasOwn(mocks, id)) {
                    return mocks[id];
                }
                throw new Error(`Unexpected import: ${id}`);
            },
        },
        { filename: file },
    );
    return module.exports as CartridgeFiles[K];
}
