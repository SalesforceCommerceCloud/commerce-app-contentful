const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { cartridgesRoot } = require("./package.cjs");
const scripts = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge/scripts");

/** Load actual BM helpers and standalone actions; only explicit external mocks are allowed. */
function cartridge(mocks, globals = {}) {
    const cache = new Map();
    const request = { locale: "en_US", ...globals.request };
    function imports(from) {
        return (id) => {
            if (Object.hasOwn(mocks, id)) {
                return mocks[id];
            }
            if (
                id === "int_contentful/cartridge/scripts/previewSettings" ||
                id === "int_contentful/cartridge/scripts/uiResources"
            ) {
                return load(id);
            }
            if (id.startsWith("bm_contentful/cartridge/scripts/")) {
                return load(id.slice("bm_contentful/cartridge/scripts/".length));
            }
            if (id.startsWith(".")) {
                return load(path.relative(scripts, path.resolve(path.dirname(from), id)));
            }
            if (id === "dw/util/StringUtils") {
                return { format: require("./localization.cjs").format };
            }
            throw new Error(`Unexpected import: ${id}`);
        };
    }
    function filename(file) {
        const absolute = path.resolve(scripts, file.endsWith(".js") ? file : `${file}.js`);
        assert.ok(absolute.startsWith(scripts + path.sep), "BM imports must stay inside the cartridge scripts");
        return absolute;
    }
    function load(file) {
        const absolute = file.startsWith("int_contentful/cartridge/scripts/")
            ? path.join(
                  cartridgesRoot,
                  "site_cartridges/int_contentful/cartridge/scripts",
                  `${file.slice("int_contentful/cartridge/scripts/".length)}.js`,
              )
            : filename(file);
        if (!cache.has(absolute)) {
            const module = { exports: {} };
            vm.runInNewContext(
                fs.readFileSync(absolute, "utf8"),
                {
                    ...globals,
                    request,
                    module,
                    exports: module.exports,
                    require: imports(absolute),
                },
                { filename: absolute },
            );
            cache.set(absolute, module.exports);
        }
        return cache.get(absolute);
    }
    function action(name, actionRequest = {}, response = {}, session = {}) {
        actionRequest.locale ??= "en_US";
        request.locale = actionRequest.locale;
        const absolute = filename(`contentful/${name}`);
        const source = fs.readFileSync(absolute, "utf8");
        const declared = new Set(Array.from(source.matchAll(/@output\s+(\w+)\s*:\s*Object/g), (match) => match[1]));
        const pdict = new Proxy(
            {},
            {
                set(target, key, value) {
                    assert.ok(declared.has(key), `Undeclared pipeline output: ${key}`);
                    target[key] = value;
                    return true;
                },
            },
        );
        const context = {
            ...globals,
            require: imports(absolute),
            request: actionRequest,
            response,
            session,
            PIPELET_NEXT: 0,
        };
        // No module/exports: Script pipelets execute outside the CommonJS wrapper.
        vm.runInNewContext(source, context, { filename: absolute });
        assert.equal(context.execute(pdict), 0);
        return pdict;
    }
    return { load, action };
}
module.exports = { cartridge };
