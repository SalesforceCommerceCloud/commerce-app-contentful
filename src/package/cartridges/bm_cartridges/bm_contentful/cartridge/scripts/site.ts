"use strict";

import Site = require("dw/system/Site");

/** Resolve BM's selected merchant site, excluding its organization site and browser IDs. */
function getSelectedSite() {
    const current = Site.getCurrent();
    // Accept the current site only when it appears in the merchant site list.
    const id = current.getID();
    return Site.getAllSites()
        .toArray()
        .some((candidate) => candidate.getID() === id)
        ? current
        : null;
}
export = { getSelectedSite };
