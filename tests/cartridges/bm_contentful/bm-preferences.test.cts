import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import { cartridge, mockSite, type PreferenceSiteMock } from "../../helpers/typed-cartridge.cjs";

type PreferenceValue = string | number | boolean | null;
interface Options {
    missing?: string;
    rejected?: string;
    clearAsNull?: boolean;
    actual?: (id: string, values: Record<string, PreferenceValue>) => PreferenceValue;
}

function preferences({ missing, rejected, clearAsNull = false, actual }: Options = {}) {
    let values: Record<string, PreferenceValue> = {
        contentfulSpaceId: "original",
        contentfulCdaToken: "secret",
        count: 1,
        enabled: true,
    };
    const writes: string[] = [];
    const events: string[] = [];
    let transactions = 0;
    const site = {
        getPreferences: () => ({
            describe: () => ({
                getCustomAttributeDefinition: (id) => {
                    events.push(`metadata:${id}`);
                    return id !== missing ? {} : null;
                },
            }),
        }),
        setCustomPreferenceValue(id, value) {
            events.push(`write:${id}`);
            writes.push(id);
            if (id !== rejected) {
                values[id] = clearAsNull && value === "" ? null : value;
            }
        },
        getCustomPreferenceValue(id) {
            events.push(`read:${id}`);
            return actual ? actual(id, values) : values[id];
        },
    } satisfies PreferenceSiteMock;
    const api = cartridge({
        "dw/system/Transaction": {
            wrap(work) {
                transactions++;
                const before = { ...values };
                try {
                    return work();
                } catch (error) {
                    values = before;
                    throw error;
                }
            },
        },
    }).load("preferences");
    return { api, site: mockSite(site), writes, events, transactions: () => transactions, values: () => values };
}

function attempt(work: () => void) {
    try {
        work();
    } catch {
        /* Side-effect expectations are independent of the separately tested error contract. */
    }
}

describe("preferences.writePreferences", () => {
    test("runs the update in one transaction", () => {
        const h = preferences();
        h.api.writePreferences(h.site, { count: 2 });
        assert.equal(h.transactions(), 1);
    });
    test("uses the public setter for each authored preference", () => {
        const h = preferences();
        h.api.writePreferences(h.site, { contentfulSpaceId: "updated", count: 0, enabled: false });
        assert.deepEqual(h.writes, ["contentfulSpaceId", "count", "enabled"]);
    });
    test("verifies every public setter result through preference readback", () => {
        const h = preferences();
        h.api.writePreferences(h.site, { contentfulSpaceId: "updated", count: 0 });
        assert.deepEqual(
            h.events.filter((event) => event.startsWith("read:")),
            ["read:contentfulSpaceId", "read:count"],
        );
    });
    test("preflights all metadata before the first write", () => {
        const h = preferences();
        h.api.writePreferences(h.site, { contentfulSpaceId: "updated", count: 0 });
        assert.deepEqual(h.events.slice(0, 3), [
            "metadata:contentfulSpaceId",
            "metadata:count",
            "write:contentfulSpaceId",
        ]);
    });
    for (const [label, id, value] of [
        ["string", "contentfulSpaceId", "updated"],
        ["zero", "count", 0],
        ["false", "enabled", false],
    ] as const) {
        test(`persists a ${label} preference value`, () => {
            const h = preferences();
            h.api.writePreferences(h.site, { [id]: value });
            assert.equal(h.values()[id], value);
        });
    }
    test("preserves preferences not included in the update", () => {
        const h = preferences();
        h.api.writePreferences(h.site, { count: 2 });
        assert.equal(h.values().contentfulCdaToken, "secret");
    });
    test("rejects missing preference metadata", () => {
        const h = preferences({ missing: "count" });
        assert.throws(() => h.api.writePreferences(h.site, { contentfulSpaceId: "updated", count: 2 }), /metadata/);
    });
    test("does not write any preference when later metadata is absent", () => {
        const h = preferences({ missing: "count" });
        attempt(() => h.api.writePreferences(h.site, { contentfulSpaceId: "updated", count: 2 }));
        assert.deepEqual(h.writes, []);
    });
    test("retains the original preferences after metadata preflight fails", () => {
        const h = preferences({ missing: "count" });
        const before = { ...h.values() };
        attempt(() => h.api.writePreferences(h.site, { contentfulSpaceId: "updated", count: 2 }));
        assert.deepEqual(h.values(), before);
    });
    test("rejects a setter that silently fails to persist its value", () => {
        const h = preferences({ rejected: "count" });
        assert.throws(() => h.api.writePreferences(h.site, { count: 2 }), /verification/);
    });
    test("rolls back preceding writes when a later setter verification fails", () => {
        const h = preferences({ rejected: "count" });
        const before = { ...h.values() };
        attempt(() => h.api.writePreferences(h.site, { contentfulSpaceId: "updated", count: 2 }));
        assert.deepEqual(h.values(), before);
    });
    for (const [label, clearAsNull, expected] of [
        ["empty string", false, ""],
        ["native null", true, null],
    ] as const) {
        test(`accepts a password clear represented by ${label}`, () => {
            const h = preferences({ clearAsNull });
            h.api.writePreferences(h.site, { contentfulCdaToken: "" });
            assert.equal(h.values().contentfulCdaToken, expected);
        });
    }
    for (const [label, actual, authored] of [
        ["null for a nonempty replacement", null, "replacement"],
        ["false for a clear", false, ""],
        ["zero for a clear", 0, ""],
    ] as const) {
        test(`rejects readback of ${label}`, () => {
            const h = preferences({ actual: () => actual });
            assert.throws(() => h.api.writePreferences(h.site, { contentfulCdaToken: authored }), /verification/);
        });
        test(`restores the previous password after readback of ${label}`, () => {
            const h = preferences({ actual: () => actual });
            attempt(() => h.api.writePreferences(h.site, { contentfulCdaToken: authored }));
            assert.equal(h.values().contentfulCdaToken, "secret");
        });
    }
    test("rejects absent metadata even when a clear would read back as null", () => {
        const h = preferences({ missing: "contentfulPreviewToken", actual: () => null });
        assert.throws(() => h.api.writePreferences(h.site, { contentfulPreviewToken: "" }), /metadata/);
    });
    test("does not invoke the setter for a clear lacking metadata", () => {
        const h = preferences({ missing: "contentfulPreviewToken", actual: () => null });
        attempt(() => h.api.writePreferences(h.site, { contentfulPreviewToken: "" }));
        assert.deepEqual(h.writes, []);
    });
});
