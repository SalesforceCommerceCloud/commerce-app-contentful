"use strict";

const path = require("node:path");

// Runtime tests read the same completed CAP tree that is validated and packaged.
// Missing build output must fail rather than silently executing authoring sources.
const packageRoot = path.resolve(__dirname, "../../dist/package");
const cartridgesRoot = path.join(packageRoot, "cartridges");

module.exports = { packageRoot, cartridgesRoot };
