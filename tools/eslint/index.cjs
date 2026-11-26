"use strict";

module.exports = {
    rules: {
        "module-exists": require("./rules/module-exists.cjs"),
        "prefer-module-constants": require("./rules/prefer-module-constants.cjs"),
    },
};
