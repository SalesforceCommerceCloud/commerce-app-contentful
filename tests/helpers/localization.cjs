"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { cartridgesRoot } = require("./package.cjs");
const root = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge");
const siteRoot = path.join(cartridgesRoot, "site_cartridges/int_contentful/cartridge");
function catalogPath(name) {
    const bm = path.join(root, "templates/resources", `${name}.properties`);
    return fs.existsSync(bm) ? bm : path.join(siteRoot, "templates/resources", `${name}.properties`);
}
/** Read this project's UTF-8, single-line catalog convention; fail on missing/duplicate keys. */
function catalog(name) {
    const messages = {};
    for (const line of fs.readFileSync(catalogPath(name), "utf8").split(/\r?\n/)) {
        if (!line || line.startsWith("#")) {
            continue;
        }
        const separator = line.indexOf("=");
        const key = line.slice(0, separator);
        if (separator < 1 || /\s/.test(key) || Object.hasOwn(messages, key)) {
            throw new Error(`Invalid resource key: ${key}`);
        }
        messages[key] = line.slice(separator + 1);
    }
    return messages;
}
/** Resource mock with optional locale-specific overrides and base-catalog fallback. */
function resource(overrides = {}) {
    return {
        msg(key, bundle, fallback) {
            const base = bundle.replace(/_[a-z]{2}(?:_[A-Z]{2})?$/, "");
            const messages = fs.existsSync(catalogPath(bundle)) ? catalog(bundle) : {};
            return overrides[bundle]?.[key] ?? overrides[base]?.[key] ?? messages[key] ?? fallback ?? key;
        },
        msgf(key, bundle, fallback, ...values) {
            return format(this.msg(key, bundle, fallback), ...values);
        },
    };
}
/** Model the MessageFormat constructs used by the shipped messages. */
function format(pattern, ...values) {
    return pattern.replace(/''|'(?:[^']|'')*'|\{(\d+)(?:,number,0)?\}/g, (match, index) => {
        if (index !== undefined) {
            return String(values[index]);
        }
        return match === "''" ? "'" : match.slice(1, -1).replace(/''/g, "'");
    });
}
/** Execute the real adapter; only its native resource and formatting dependencies are mocked. */
function uiResources(locale = "en_US", native = resource()) {
    const module = { exports: {} };
    const filename = path.join(siteRoot, "scripts/uiResources.js");
    const imports = { "dw/web/Resource": native, "dw/util/StringUtils": { format } };
    vm.runInNewContext(
        fs.readFileSync(filename, "utf8"),
        {
            module,
            request: { locale },
            require(id) {
                if (!Object.hasOwn(imports, id)) {
                    throw new Error(`Unexpected resource adapter import: ${id}`);
                }
                return imports[id];
            },
        },
        { filename },
    );
    return module.exports;
}
/** Model a serializable Script API HashMap, including its put API. */
class HashMap {
    put(key, value) {
        this[key] = value;
    }
}
/** Execute the real server-side localization initializer against mocked platform APIs. */
function initializer(locale = "en_US", overrides = {}) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(root, "scripts/localization.js"), "utf8"), {
        module,
        request: { locale },
        require: (id) =>
            ({
                "int_contentful/cartridge/scripts/uiResources": uiResources(locale, resource(overrides)),
                "dw/util/HashMap": HashMap,
            })[id],
    });
    return module.exports;
}
/** Build the same serialized editor localization payload delivered by the platform. */
function configuration(locale = "en_US", overrides = {}) {
    const config = {};
    initializer(locale, overrides).initialize({
        configuration: {
            put: (key, value) => {
                config[key] = value;
            },
        },
    });
    return JSON.parse(JSON.stringify(config));
}
module.exports = { catalog, resource, format, uiResources, initializer, configuration };
