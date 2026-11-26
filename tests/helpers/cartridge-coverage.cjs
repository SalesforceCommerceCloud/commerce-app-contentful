/**
 * Attribute cartridge source executed through VM/JSDOM to its deployed file.
 * Preloaded by coverage commands; source files on disk remain unchanged.
 */
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const readFileSync = fs.readFileSync;
const { cartridgesRoot } = require("./package.cjs");
const cartridgeRoot = cartridgesRoot + path.sep;

// The harness reads scripts as strings before passing them to VM or window.eval.
// A sourceURL also identifies anonymous evals and normalizes existing VM filenames.
fs.readFileSync = function (file, ...args) {
    const source = readFileSync.call(this, file, ...args);
    if (typeof file === "string" && typeof source === "string") {
        const absolute = path.resolve(file);
        if (absolute.startsWith(cartridgeRoot) && absolute.endsWith(".js")) {
            return `${source}\n//# sourceURL=${pathToFileURL(absolute).href}\n`;
        }
    }
    return source;
};
