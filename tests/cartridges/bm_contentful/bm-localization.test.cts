import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import { initialize } from "./helpers/localization-units.fixture.cjs";

describe("localization.initialize", () => {
    for (const [input, expected] of [
        ["default", "en"],
        ["de_DE", "de-DE"],
        ["zh_Hant_TW", "zh-Hant-TW"],
        ["en-US", "en-US"],
    ] as const) {
        test(`serializes BM locale ${input} as ${expected}`, () => {
            assert.equal(initialize(input).locale, expected);
        });
    }
    test("publishes only the localization dictionary and UI locale", () => {
        assert.deepEqual(Object.keys(initialize()).sort(), ["locale", "localization"]);
    });
    for (const key of ["entry.clear", "image.choose", "video.selected", "retry", "originError"]) {
        test(`uses the request's resource translation for ${key}`, () => {
            assert.equal(
                initialize("de_DE", { contentfulPicker: { [key]: "Translated" } }).localization![key],
                "Translated",
            );
        });
    }
    for (const key of [
        "entry.matches",
        "entry.matchesMore",
        "entry.recent",
        "entry.recentMore",
        "image.results",
        "image.resultsMore",
        "video.results",
        "video.resultsMore",
    ]) {
        for (const category of ["zero", "two", "few", "many"]) {
            test(`fills ${key}.${category} from its translated other form when absent`, () => {
                const dictionary = initialize("ar", {
                    contentfulPicker: { [`${key}.other`]: "Translated {0}" },
                }).localization!;
                assert.equal(dictionary[`${key}.${category}`], "Translated {0}");
            });
        }
    }
    for (const category of ["zero", "one", "two", "few", "many", "other"]) {
        test(`preserves an explicitly translated ${category} plural category`, () => {
            assert.equal(
                initialize("ar", { contentfulPicker: { [`video.results.${category}`]: "Translated {0}" } })
                    .localization![`video.results.${category}`],
                "Translated {0}",
            );
        });
    }
});
