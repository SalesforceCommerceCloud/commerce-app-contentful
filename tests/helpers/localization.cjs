"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { cartridgesRoot } = require("./package.cjs");
const root = path.join(cartridgesRoot, "bm_cartridges/bm_contentful/cartridge");
/** Read this project's UTF-8, single-line catalog convention; fail on missing/duplicate keys. */
function catalog(name) {
    const messages = {};
    for (const line of fs
        .readFileSync(path.join(root, "templates/resources", `${name}.properties`), "utf8")
        .split(/\r?\n/)) {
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
            const value = overrides[bundle]?.[key] ?? catalog(bundle)[key] ?? fallback;
            if (value == null) {
                throw new Error(`Missing resource: ${bundle}:${key}`);
            }
            return value;
        },
        msgf(key, bundle, fallback, ...values) {
            return this.msg(key, bundle, fallback).replace(/\{(\d+)(?:,number,0)?\}/g, (_, index) =>
                String(values[index]),
            );
        },
    };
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
        require: (id) => ({ "dw/web/Resource": resource(overrides), "dw/util/HashMap": HashMap })[id],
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
module.exports = { catalog, resource, initializer, configuration };
