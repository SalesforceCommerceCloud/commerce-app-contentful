import fs = require("node:fs");
import path = require("node:path");
import vm = require("node:vm");
import assert = require("node:assert/strict");
import { fixtureRequire } from "../../../helpers/environment.cjs";
import type { CartridgeModules } from "../../../helpers/typed-cartridge.cjs";
const { cartridgesRoot } = fixtureRequire("./helpers/package.cjs");
const { resource, uiResources } = fixtureRequire("./helpers/localization.cjs");
const base = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge");
interface LocalizationConfig {
    locale?: string;
    localization?: Record<string, string>;
}
interface BrowserMessages {
    locale: string;
    direction: string;
    count(key: string, value: number): string;
    text(key: string, ...values: unknown[]): string;
    number(value: number, places?: number): string;
}
function browserMessages(config: LocalizationConfig = {}, directionInfo?: Record<string, unknown>): BrowserMessages {
    const filename = path.join(base, "static/default/experience/editors/contentful/localization.js");
    const window = {} as { ContentfulLocalization: { create(config: LocalizationConfig): BrowserMessages } };
    const globals =
        directionInfo === undefined
            ? {}
            : {
                  Intl: {
                      Locale: class {
                          constructor() {
                              Object.assign(this, directionInfo);
                          }
                      },
                      PluralRules: Intl.PluralRules,
                      NumberFormat: Intl.NumberFormat,
                  },
              };
    vm.runInNewContext(fs.readFileSync(filename, "utf8"), { window, ...globals }, { filename });
    return window.ContentfulLocalization.create(config);
}
function initialize(locale = "en_US", overrides: Record<string, Record<string, string>> = {}) {
    const filename = path.join(base, "scripts/localization.js");
    const module = { exports: {} as CartridgeModules["localization"] };
    class HashMap {
        [key: string]: unknown;
        put(key: string, value: unknown) {
            this[key] = value;
        }
    }
    const imports: Record<string, unknown> = {
        "int_contentful/cartridge/scripts/uiResources": uiResources(locale, resource(overrides)),
        "dw/util/HashMap": HashMap,
    };
    vm.runInNewContext(
        fs.readFileSync(filename, "utf8"),
        {
            module,
            request: { locale },
            require(id: string) {
                assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`);
                return imports[id];
            },
        },
        { filename },
    );
    const config: Record<string, unknown> = {};
    module.exports.initialize({
        configuration: {
            put(key: string, value: unknown) {
                config[key] = value;
            },
        },
    } as unknown as Parameters<CartridgeModules["localization"]["initialize"]>[0]);
    return JSON.parse(JSON.stringify(config)) as LocalizationConfig;
}
export { base, browserMessages, initialize, LocalizationConfig, BrowserMessages };
