import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import { browserMessages } from "./helpers/localization-units.fixture.cjs";

describe("ContentfulLocalization.create", () => {
    test("exposes the configured UI locale", () => {
        assert.equal(browserMessages({ locale: "de-DE" }).locale, "de-DE");
    });
    test("defaults an absent locale to English", () => {
        assert.equal(browserMessages().locale, "en");
    });
    test("defaults an empty locale to English", () => {
        assert.equal(browserMessages({ locale: "" }).locale, "en");
    });
    for (const [name, info, expected] of [
        ["getTextInfo", { getTextInfo: () => ({ direction: "rtl" }) }, "rtl"],
        ["textInfo", { textInfo: { direction: "rtl" } }, "rtl"],
        ["unavailable direction APIs", {}, "ltr"],
    ] as const) {
        test(`resolves direction using ${name}`, () => {
            assert.equal(browserMessages({}, info).direction, expected);
        });
    }
});

describe("ContentfulLocalization.number", () => {
    test("uses locale-specific decimal and grouping separators", () => {
        assert.equal(browserMessages({ locale: "de-DE" }).number(1234.5, 1), "1.234,5");
    });
    test("defaults to zero fraction digits", () => {
        assert.equal(browserMessages({ locale: "en-US" }).number(1234.5), "1,235");
    });
    test("preserves the requested number of fraction digits", () => {
        assert.equal(browserMessages({ locale: "en-US" }).number(1.2, 3), "1.200");
    });
});

describe("ContentfulLocalization.text", () => {
    test("returns a configured message", () => {
        assert.equal(browserMessages({ localization: { retry: "Try again" } }).text("retry"), "Try again");
    });
    test("preserves an unknown message key", () => {
        assert.equal(browserMessages().text("unknown.key"), "unknown.key");
    });
    test("retains a placeholder without a supplied value", () => {
        assert.equal(
            browserMessages({ localization: { choose: "Value {0} / {1}" } }).text("choose", "one"),
            "Value one / {1}",
        );
    });
    test("substitutes literal replacement text once", () => {
        assert.equal(
            browserMessages({ localization: { selected: "{0} — الفيديو المحدد" } }).text(
                "selected",
                "<script>$&{1}</script>",
            ),
            "<script>$&{1}</script> — الفيديو المحدد",
        );
    });
});

describe("ContentfulLocalization.count", () => {
    const categories = [
        [0, "zero"],
        [1, "one"],
        [2, "two"],
        [3, "few"],
        [11, "many"],
        [100, "other"],
    ] as const;
    for (const [value, category] of categories) {
        test(`uses the Arabic ${category} plural category for ${value}`, () => {
            const messages = browserMessages({
                locale: "ar",
                localization: Object.fromEntries(
                    categories.map(([, name]) => [`video.results.${name}`, `${name}: {0}`]),
                ),
            });
            assert.equal(
                messages.count("video.results", value),
                `${category}: ${new Intl.NumberFormat("ar").format(value)}`,
            );
        });
    }
    test("falls back to the other form when a category is untranslated", () => {
        assert.equal(
            browserMessages({ locale: "ar", localization: { "image.results.other": "{0} images" } }).count(
                "image.results",
                3,
            ),
            `${new Intl.NumberFormat("ar").format(3)} images`,
        );
    });
    test("preserves the other-form key when no count message exists", () => {
        assert.equal(browserMessages().count("missing", 1), "missing.other");
    });
});
