"use strict";

import Transaction = require("dw/system/Transaction");

/** Apply verified preference writes atomically; shared by manual and guided setup. */
function writePreferences(site: dw.system.Site, values: Record<string, string | number | boolean>) {
    Transaction.wrap(() => {
        // Preflight also rejects missing metadata for clears: their null readback would
        // otherwise look like a successfully cleared empty string.
        const definitions = site.getPreferences().describe();
        Object.keys(values).forEach((id) => {
            if (!definitions.getCustomAttributeDefinition(id)) {
                throw new Error("Required preference metadata is missing");
            }
        });
        Object.keys(values).forEach((id) => {
            // Use the public setter and verify each value within the transaction.
            // Throw on any mismatch so all preceding writes are rolled back.
            site.setCustomPreferenceValue(id, values[id]);
            const actual = site.getCustomPreferenceValue(id);
            // Cleared string attributes can be represented as null.
            if (actual !== values[id] && !(values[id] === "" && actual === null)) {
                throw new Error("Preference write verification failed");
            }
        });
    });
}
export = { writePreferences };
