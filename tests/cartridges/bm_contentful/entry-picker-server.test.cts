import { test } from "node:test";
import assert = require("node:assert/strict");
import { entry, result, summary, page, server, csrf } from "./helpers/entry-picker.fixture.cjs";

test("entry service: returns success for a published exact-ID lookup", () => {
    const app = server(() => {
        return result([entry("entry1", "featurePanel", "<script>title</script>")]);
    });
    const response = app.request({ ...csrf, q: "entry1", site: "attacker" });
    assert.equal(response.status, 200);
});

test("entry service: returns only safe summaries for exact-ID lookup", () => {
    const app = server(() => {
        return result([entry("entry1", "featurePanel", "<script>title</script>")]);
    });
    const response = app.request({ ...csrf, q: "entry1", site: "attacker" });

    assert.deepEqual(response.data, page([summary("entry1", "<script>title</script>")]));
});

test("entry service: uses native response expiry for exact-ID lookup", () => {
    const app = server(() => {
        return result([entry("entry1", "featurePanel", "<script>title</script>")]);
    });
    const response = app.request({ ...csrf, q: "entry1", site: "attacker" });

    assert.equal(response.expires, 0);
});

test("entry service: does not write the restricted Cache-Control response header", () => {
    const app = server(() => {
        return result([entry("entry1", "featurePanel", "<script>title</script>")]);
    });
    const response = app.request({ ...csrf, q: "entry1", site: "attacker" });

    assert.equal(response.headers["Cache-Control"], undefined);
});

test("entry service: uses the default Delivery host for exact-ID lookup", () => {
    const app = server(() => {
        return result([entry("entry1", "featurePanel", "<script>title</script>")]);
    });
    app.request({ ...csrf, q: "entry1", site: "attacker" });

    assert.equal(app.calls[0].url.host, "cdn.contentful.com");
});

test("entry service: uses selected-site Delivery credentials", () => {
    const app = server(() => {
        return result([entry("entry1", "featurePanel", "<script>title</script>")]);
    });
    app.request({ ...csrf, q: "entry1", site: "attacker" });

    assert.equal(app.calls[0].headers.Authorization, "Bearer delivery-secret");
});

test("entry service: omits private entry fields from the response", () => {
    const app = server(() => {
        return result([entry("entry1", "featurePanel", "<script>title</script>")]);
    });
    const response = app.request({ ...csrf, q: "entry1", site: "attacker" });

    assert.equal(response.body.includes("private content"), false);
});

test("entry service: omits credentials from picker logs", () => {
    const app = server(() => {
        return result([entry("entry1", "featurePanel", "<script>title</script>")]);
    });
    app.request({ ...csrf, q: "entry1", site: "attacker" });

    assert.equal(JSON.stringify(app.logs).includes("secret"), false);
});
test("entry service: falls back from an exact miss to exactly one text search", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    app.request({ ...csrf, q: "sale" });
    assert.equal(app.calls.length, 2);
});

test("entry service: bounds the first text page to 25 entries", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    const first = app.request({ ...csrf, q: "sale" });

    assert.equal(first.data!.items!.length, 25);
});

test("entry service: returns the next text-search offset", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    const first = app.request({ ...csrf, q: "sale" });

    assert.equal(first.data!.nextOffset, 25);
});

test("entry service: preserves the free-text search query", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    app.request({ ...csrf, q: "sale" });

    const search = app.calls[1].url;
    assert.equal(search.searchParams.get("query"), "sale");
});

test("entry service: bounds the provider text page size", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    app.request({ ...csrf, q: "sale" });

    const search = app.calls[1].url;

    assert.equal(search.searchParams.get("limit"), "25");
});

test("entry service: searches independently of configured model mappings", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    app.request({ ...csrf, q: "sale" });

    const search = app.calls[1].url;

    assert.equal(search.searchParams.has("sys.contentType.sys.id[in]"), false);
});

test("entry service: returns the next provider page beyond 1000 entries", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    const first = app.request({ ...csrf, q: "sale" });

    const second = app.request({
        ...csrf,
        q: "sale",
        offset: first.data!.nextOffset,
    });
    assert.equal(second.data!.items!.length, 1);
});

test("entry service: requests only one provider page after the first result page", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    const first = app.request({ ...csrf, q: "sale" });

    app.request({
        ...csrf,
        q: "sale",
        offset: first.data!.nextOffset,
    });

    assert.equal(app.calls.length, 3);
});

test("entry service: does not repeat exact-ID lookup during pagination", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    const first = app.request({ ...csrf, q: "sale" });

    app.request({
        ...csrf,
        q: "sale",
        offset: first.data!.nextOffset,
    });

    assert.equal(app.calls[2].url.searchParams.has("sys.id"), false);
});

test("entry service: forwards the returned skip value on pagination", () => {
    const app = server((url: URL) => {
        if (url.searchParams.has("sys.id")) {
            return result();
        }
        const offset = Number(url.searchParams.get("skip"));
        return result(
            Array.from({ length: offset ? 1 : 25 }, (_, i) => entry(`found${offset + i}`)),
            2000,
        );
    });
    const first = app.request({ ...csrf, q: "sale" });

    app.request({
        ...csrf,
        q: "sale",
        offset: first.data!.nextOffset,
    });

    assert.equal(app.calls[2].url.searchParams.get("skip"), "25");
});
test("entry service: returns an empty page for a missing saved ID", () => {
    const missing = server();
    assert.deepEqual(missing.request({ ...csrf, entryId: "saved" }).data, page());
});

test("entry service: never falls back from saved-ID hydration to catalog search", () => {
    const missing = server();
    missing.request({ ...csrf, entryId: "saved" });
    assert.equal(missing.calls.length, 1);
});

test("entry service: hydrates unmapped saved entries", () => {
    const app = server(() => result([entry("saved", "unmapped")]));
    app.preferences.contentfulContentMappings = "invalid";
    assert.deepEqual(app.request({ ...csrf, entryId: "saved" }).data!.items, [summary("saved", "saved", "unmapped")]);
});

test("entry service: selects unmapped exact-query entries", () => {
    const app = server(() => result([entry("saved", "unmapped")]));
    app.preferences.contentfulContentMappings = "invalid";
    app.request({ ...csrf, entryId: "saved" });
    assert.deepEqual(app.request({ ...csrf, q: "saved" }).data!.items, [summary("saved", "saved", "unmapped")]);
});

test("entry service: performs one exact lookup per saved or matching query request", () => {
    const app = server(() => result([entry("saved", "unmapped")]));
    app.preferences.contentfulContentMappings = "invalid";
    app.request({ ...csrf, entryId: "saved" });
    app.request({ ...csrf, q: "saved" });
    assert.equal(app.calls.length, 2);
});
test("entry service: uses Contentful display fields for labels independently of mappings", () => {
    const app = server(
        (url: {
            searchParams: {
                has: (arg0: string) => unknown;
                get: (arg0: string) => unknown;
            };
        }) => {
            if (url.searchParams.has("sys.id")) {
                return result();
            }

            return result([entry("allowed", "custom", "Label"), entry("other", "unmapped")]);
        },
        () =>
            result([
                {
                    sys: { id: "custom" },
                    name: "Custom",
                    displayField: "heading",
                    fields: ["private schema"],
                },
            ]),
    );
    Object.assign(app.preferences, {
        contentfulContentMappings: JSON.stringify({
            custom: { labelField: "ignored" },
        }),
        contentfulMappingMaxModels: 0,
        contentfulMappingMaxCharacters: 0,
    });
    const output = app.request({ ...csrf, q: "summer & preview=true" });
    assert.deepEqual(output.data!.items, [
        summary("allowed", "Label", "custom"),
        summary("other", "other", "unmapped"),
    ]);
});

test("entry service: returns only available model display names", () => {
    const app = server(
        (url: {
            searchParams: {
                has: (arg0: string) => unknown;
                get: (arg0: string) => unknown;
            };
        }) => {
            if (url.searchParams.has("sys.id")) {
                return result();
            }

            return result([entry("allowed", "custom", "Label"), entry("other", "unmapped")]);
        },
        () =>
            result([
                {
                    sys: { id: "custom" },
                    name: "Custom",
                    displayField: "heading",
                    fields: ["private schema"],
                },
            ]),
    );
    Object.assign(app.preferences, {
        contentfulContentMappings: JSON.stringify({
            custom: { labelField: "ignored" },
        }),
        contentfulMappingMaxModels: 0,
        contentfulMappingMaxCharacters: 0,
    });
    const output = app.request({ ...csrf, q: "summer & preview=true" });

    assert.deepEqual(output.data!.contentTypeNames, { custom: "Custom" });
});

test("entry service: omits private model schema fields", () => {
    const app = server(
        (url: {
            searchParams: {
                has: (arg0: string) => unknown;
                get: (arg0: string) => unknown;
            };
        }) => {
            if (url.searchParams.has("sys.id")) {
                return result();
            }

            return result([entry("allowed", "custom", "Label"), entry("other", "unmapped")]);
        },
        () =>
            result([
                {
                    sys: { id: "custom" },
                    name: "Custom",
                    displayField: "heading",
                    fields: ["private schema"],
                },
            ]),
    );
    Object.assign(app.preferences, {
        contentfulContentMappings: JSON.stringify({
            custom: { labelField: "ignored" },
        }),
        contentfulMappingMaxModels: 0,
        contentfulMappingMaxCharacters: 0,
    });
    const output = app.request({ ...csrf, q: "summer & preview=true" });

    assert.equal(JSON.stringify(output).includes("private schema"), false);
});

test("entry service: omits private authored fields", () => {
    const app = server(
        (url: {
            searchParams: {
                has: (arg0: string) => unknown;
                get: (arg0: string) => unknown;
            };
        }) => {
            if (url.searchParams.has("sys.id")) {
                return result();
            }

            return result([entry("allowed", "custom", "Label"), entry("other", "unmapped")]);
        },
        () =>
            result([
                {
                    sys: { id: "custom" },
                    name: "Custom",
                    displayField: "heading",
                    fields: ["private schema"],
                },
            ]),
    );
    Object.assign(app.preferences, {
        contentfulContentMappings: JSON.stringify({
            custom: { labelField: "ignored" },
        }),
        contentfulMappingMaxModels: 0,
        contentfulMappingMaxCharacters: 0,
    });
    const output = app.request({ ...csrf, q: "summer & preview=true" });

    assert.equal(JSON.stringify(output).includes("private content"), false);
});

test("entry service: performs one exact probe followed by one published text lookup", () => {
    const app = server(
        (url: {
            searchParams: {
                has: (arg0: string) => unknown;
                get: (arg0: string) => unknown;
            };
        }) => {
            if (url.searchParams.has("sys.id")) {
                return result();
            }

            return result([entry("allowed", "custom", "Label"), entry("other", "unmapped")]);
        },
        () =>
            result([
                {
                    sys: { id: "custom" },
                    name: "Custom",
                    displayField: "heading",
                    fields: ["private schema"],
                },
            ]),
    );
    Object.assign(app.preferences, {
        contentfulContentMappings: JSON.stringify({
            custom: { labelField: "ignored" },
        }),
        contentfulMappingMaxModels: 0,
        contentfulMappingMaxCharacters: 0,
    });
    app.request({ ...csrf, q: "summer & preview=true" });

    assert.equal(app.calls.length, 2);
});

test(`entry service: returns success for the recent collection (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    const output = app.request({ ...csrf, q: "  " });
    assert.equal(output.status, 200);
});

test(`entry service: bounds the recent result count (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    const output = app.request({ ...csrf, q: "  " });

    assert.equal(output.data!.items!.length, Math.min(0, 100));
});

test(`entry service: reports recent overflow independently of pagination (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    const output = app.request({ ...csrf, q: "  " });

    assert.equal(output.data!.hasMore, 0 > 100);
});

test(`entry service: never exposes a next offset for bounded recent results (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    const output = app.request({ ...csrf, q: "  " });

    assert.equal(output.data!.nextOffset, null);
});

test(`entry service: uses one provider request for the recent collection (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    app.request({ ...csrf, q: "  " });

    assert.equal(app.calls.length, 1);
});

test(`entry service: returns an empty page for attempts to paginate recent entries (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    app.request({ ...csrf, q: "  " });

    assert.deepEqual(app.request({ ...csrf, offset: 100 }).data, page());
});

test(`entry service: does not request a provider page past the recent bound (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });
    assert.equal(app.calls.length, 1);
});

test(`entry service: keeps recent entries available with empty mappings (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });

    app.preferences.contentfulContentMappings = "{}";
    assert.equal(app.request(csrf).data!.items!.length, Math.min(0, 100));
});

test(`entry service: requeries recent entries independently of mappings (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });

    app.preferences.contentfulContentMappings = "{}";
    app.request(csrf);
    assert.equal(app.calls.length, 2);
});

test(`entry service: fetches model metadata only for nonempty recent responses (${String(0)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(0, 100) }, (_, index) => entry(`recent${index}`)),
            0,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });

    app.preferences.contentfulContentMappings = "{}";
    app.request(csrf);

    assert.equal(app.metadataCalls.length, 0);
});

test(`entry service: returns success for the recent collection (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    const output = app.request({ ...csrf, q: "  " });
    assert.equal(output.status, 200);
});

test(`entry service: bounds the recent result count (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    const output = app.request({ ...csrf, q: "  " });

    assert.equal(output.data!.items!.length, Math.min(100, 100));
});

test(`entry service: reports recent overflow independently of pagination (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    const output = app.request({ ...csrf, q: "  " });

    assert.equal(output.data!.hasMore, 100 > 100);
});

test(`entry service: never exposes a next offset for bounded recent results (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    const output = app.request({ ...csrf, q: "  " });

    assert.equal(output.data!.nextOffset, null);
});

test(`entry service: uses one provider request for the recent collection (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    app.request({ ...csrf, q: "  " });

    assert.equal(app.calls.length, 1);
});

test(`entry service: returns an empty page for attempts to paginate recent entries (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    app.request({ ...csrf, q: "  " });

    assert.deepEqual(app.request({ ...csrf, offset: 100 }).data, page());
});

test(`entry service: does not request a provider page past the recent bound (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });
    assert.equal(app.calls.length, 1);
});

test(`entry service: keeps recent entries available with empty mappings (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });

    app.preferences.contentfulContentMappings = "{}";
    assert.equal(app.request(csrf).data!.items!.length, Math.min(100, 100));
});

test(`entry service: requeries recent entries independently of mappings (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });

    app.preferences.contentfulContentMappings = "{}";
    app.request(csrf);
    assert.equal(app.calls.length, 2);
});

test(`entry service: fetches model metadata only for nonempty recent responses (${String(100)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(100, 100) }, (_, index) => entry(`recent${index}`)),
            100,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });

    app.preferences.contentfulContentMappings = "{}";
    app.request(csrf);

    assert.equal(app.metadataCalls.length, 2);
});

test(`entry service: returns success for the recent collection (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    const output = app.request({ ...csrf, q: "  " });
    assert.equal(output.status, 200);
});

test(`entry service: bounds the recent result count (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    const output = app.request({ ...csrf, q: "  " });

    assert.equal(output.data!.items!.length, Math.min(101, 100));
});

test(`entry service: reports recent overflow independently of pagination (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    const output = app.request({ ...csrf, q: "  " });

    assert.equal(output.data!.hasMore, 101 > 100);
});

test(`entry service: never exposes a next offset for bounded recent results (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    const output = app.request({ ...csrf, q: "  " });

    assert.equal(output.data!.nextOffset, null);
});

test(`entry service: uses one provider request for the recent collection (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    app.request({ ...csrf, q: "  " });

    assert.equal(app.calls.length, 1);
});

test(`entry service: returns an empty page for attempts to paginate recent entries (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    app.request({ ...csrf, q: "  " });

    assert.deepEqual(app.request({ ...csrf, offset: 100 }).data, page());
});

test(`entry service: does not request a provider page past the recent bound (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });
    assert.equal(app.calls.length, 1);
});

test(`entry service: keeps recent entries available with empty mappings (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });

    app.preferences.contentfulContentMappings = "{}";
    assert.equal(app.request(csrf).data!.items!.length, Math.min(101, 100));
});

test(`entry service: requeries recent entries independently of mappings (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });

    app.preferences.contentfulContentMappings = "{}";
    app.request(csrf);
    assert.equal(app.calls.length, 2);
});

test(`entry service: fetches model metadata only for nonempty recent responses (${String(101)})`, () => {
    const app = server(() => {
        return result(
            Array.from({ length: Math.min(101, 100) }, (_, index) => entry(`recent${index}`)),
            101,
        );
    });
    app.request({ ...csrf, q: "  " });

    app.request({ ...csrf, offset: 100 });

    app.preferences.contentfulContentMappings = "{}";
    app.request(csrf);

    assert.equal(app.metadataCalls.length, 2);
});
test("entry service: returns success after metadata enrichment", () => {
    const app = server(
        () => result([entry("saved")]),
        () => {
            return result([
                {
                    sys: { id: "featurePanel" },
                    name: "Hero Banner",
                    displayField: "heading",
                    fields: ["private schema"],
                },
                { sys: { id: "unsolicited" }, name: "Do not return" },
            ]);
        },
    );
    app.preferences.contentfulContentMappings = "invalid";
    app.preferences.contentfulSpaceId = "selected-site-space";
    const output = app.request({ ...csrf, entryId: "saved" });
    assert.equal(output.status, 200);
});

test("entry service: ignores unsolicited model names outside returned entry types", () => {
    const app = server(
        () => result([entry("saved")]),
        () => {
            return result([
                {
                    sys: { id: "featurePanel" },
                    name: "Hero Banner",
                    displayField: "heading",
                    fields: ["private schema"],
                },
                { sys: { id: "unsolicited" }, name: "Do not return" },
            ]);
        },
    );
    app.preferences.contentfulContentMappings = "invalid";
    app.preferences.contentfulSpaceId = "selected-site-space";
    const output = app.request({ ...csrf, entryId: "saved" });

    assert.deepEqual(output.data!.contentTypeNames, {
        featurePanel: "Hero Banner",
    });
});

test("entry service: uses the configured model display field for entry labels", () => {
    const app = server(
        () => result([entry("saved")]),
        () => {
            return result([
                {
                    sys: { id: "featurePanel" },
                    name: "Hero Banner",
                    displayField: "heading",
                    fields: ["private schema"],
                },
                { sys: { id: "unsolicited" }, name: "Do not return" },
            ]);
        },
    );
    app.preferences.contentfulContentMappings = "invalid";
    app.preferences.contentfulSpaceId = "selected-site-space";
    const output = app.request({ ...csrf, entryId: "saved" });

    assert.deepEqual(output.data!.items, [summary("saved")]);
});

test("entry service: uses selected-site credentials and space for both entry and schema calls", () => {
    const app = server(
        () => result([entry("saved")]),
        () => {
            return result([
                {
                    sys: { id: "featurePanel" },
                    name: "Hero Banner",
                    displayField: "heading",
                    fields: ["private schema"],
                },
                { sys: { id: "unsolicited" }, name: "Do not return" },
            ]);
        },
    );
    app.preferences.contentfulContentMappings = "invalid";
    app.preferences.contentfulSpaceId = "selected-site-space";
    app.request({ ...csrf, entryId: "saved" });

    assert.ok(
        [...app.calls, ...app.metadataCalls].every(
            (call) =>
                call.headers.Authorization === "Bearer delivery-secret" &&
                call.url.pathname.includes("/selected-site-space/"),
        ),
    );
});

test("entry service: omits private schema fields after metadata enrichment", () => {
    const app = server(
        () => result([entry("saved")]),
        () => {
            return result([
                {
                    sys: { id: "featurePanel" },
                    name: "Hero Banner",
                    displayField: "heading",
                    fields: ["private schema"],
                },
                { sys: { id: "unsolicited" }, name: "Do not return" },
            ]);
        },
    );
    app.preferences.contentfulContentMappings = "invalid";
    app.preferences.contentfulSpaceId = "selected-site-space";
    const output = app.request({ ...csrf, entryId: "saved" });

    assert.equal(JSON.stringify(output.data).includes("private schema"), false);
});

test("entry service: refreshes schema metadata on each endpoint request", () => {
    const app = server(
        () => result([entry("saved")]),
        () => {
            return result([
                {
                    sys: { id: "featurePanel" },
                    name: "Hero Banner",
                    displayField: "heading",
                    fields: ["private schema"],
                },
                { sys: { id: "unsolicited" }, name: "Do not return" },
            ]);
        },
    );
    app.preferences.contentfulContentMappings = "invalid";
    app.preferences.contentfulSpaceId = "selected-site-space";
    app.request({ ...csrf, entryId: "saved" });

    app.request({ ...csrf, entryId: "saved" });
    assert.equal(app.metadataCalls.length, 2);
});
test("entry service: keeps entry lookup successful after metadata failure", () => {
    const app = server(
        () => result([entry("saved", "featurePanel", "Not the fallback")]),
        () => ({
            ok: false,
            error: 403,
            errorMessage: "private upstream response",
        }),
    );
    const output = app.request({ ...csrf, entryId: "saved" });
    assert.equal(output.status, 200);
});

test("entry service: falls back to entry IDs after metadata failure", () => {
    const app = server(
        () => result([entry("saved", "featurePanel", "Not the fallback")]),
        () => ({
            ok: false,
            error: 403,
            errorMessage: "private upstream response",
        }),
    );
    const output = app.request({ ...csrf, entryId: "saved" });

    assert.deepEqual(output.data!.items, [summary("saved")]);
});

test("entry service: returns no invented model names after metadata failure", () => {
    const app = server(
        () => result([entry("saved", "featurePanel", "Not the fallback")]),
        () => ({
            ok: false,
            error: 403,
            errorMessage: "private upstream response",
        }),
    );
    const output = app.request({ ...csrf, entryId: "saved" });

    assert.deepEqual(output.data!.contentTypeNames, {});
});

test("entry service: reports safe metadata-unavailable diagnostics", () => {
    const app = server(
        () => result([entry("saved", "featurePanel", "Not the fallback")]),
        () => ({
            ok: false,
            error: 403,
            errorMessage: "private upstream response",
        }),
    );
    app.request({ ...csrf, entryId: "saved" });

    assert.ok(app.logs.some(([, event]) => event === "picker.content_types_unavailable"));
});

test("entry service: omits provider error text after metadata failure", () => {
    const app = server(
        () => result([entry("saved", "featurePanel", "Not the fallback")]),
        () => ({
            ok: false,
            error: 403,
            errorMessage: "private upstream response",
        }),
    );
    const output = app.request({ ...csrf, entryId: "saved" });

    assert.equal(JSON.stringify([output.data, app.logs]).includes("private upstream response"), false);
});
test("entry service: falls back to IDs for absent or nontext display fields", () => {
    const app = server(
        () =>
            result([
                entry("missing", "missingType", "Ignore conventional title"),
                entry("object", "objectType", { private: "not a label" }),
            ]),
        () =>
            result([
                { sys: { id: "missingType" }, displayField: "absent" },
                { sys: { id: "objectType" }, displayField: "heading" },
            ]),
    );
    app.preferences.contentfulContentMappings = "invalid";
    assert.deepEqual(app.request({ ...csrf, q: "long query" }).data!.items, [
        summary("missing", "missing", "missingType"),
        summary("object", "object", "objectType"),
    ]);
});
test("entry service: supports text-query lookup through a custom Delivery host", () => {
    const app = server(() => result([entry("custom")]));
    app.preferences.contentfulHost = "delivery.example.test";
    const searched = app.request({ ...csrf, q: "custom" });
    assert.equal(searched.status, 200);
});

test("entry service: returns selected entries from a custom Delivery host", () => {
    const app = server(() => result([entry("custom")]));
    app.preferences.contentfulHost = "delivery.example.test";
    const searched = app.request({ ...csrf, q: "custom" });

    assert.equal(searched.data!.items![0].id, "custom");
});

test("entry service: supports saved-ID hydration through a custom Delivery host", () => {
    const app = server(() => result([entry("custom")]));
    app.preferences.contentfulHost = "delivery.example.test";
    app.request({ ...csrf, q: "custom" });

    assert.equal(app.request({ ...csrf, entryId: "custom" }).status, 200);
});

test("entry service: makes one request per matching lookup on a custom host", () => {
    const app = server(() => result([entry("custom")]));
    app.preferences.contentfulHost = "delivery.example.test";
    app.request({ ...csrf, q: "custom" });

    app.request({ ...csrf, entryId: "custom" });
    assert.equal(app.calls.length, 2);
});

test("entry service: fetches metadata through a custom host", () => {
    const app = server(() => result([entry("custom")]));
    app.preferences.contentfulHost = "delivery.example.test";
    app.request({ ...csrf, q: "custom" });

    app.request({ ...csrf, entryId: "custom" });

    assert.ok(app.metadataCalls.length >= 1);
});

test("entry service: uses the custom hostname for every entry request", () => {
    const app = server(() => result([entry("custom")]));
    app.preferences.contentfulHost = "delivery.example.test";
    app.request({ ...csrf, q: "custom" });

    app.request({ ...csrf, entryId: "custom" });

    assert.ok(app.calls.every(({ url }) => url.hostname === "delivery.example.test"));
});

test("entry service: uses the custom hostname for every schema request", () => {
    const app = server(() => result([entry("custom")]));
    app.preferences.contentfulHost = "delivery.example.test";
    app.request({ ...csrf, q: "custom" });

    app.request({ ...csrf, entryId: "custom" });

    assert.ok(app.metadataCalls.every(({ url }) => url.hostname === "delivery.example.test"));
});
test("entry service: accepts opaque saved IDs", () => {
    const id = "entry.release/1?include=3";
    const type = "model.release-1";
    const app = server(() => {
        return result([entry(id, type, "Release")]);
    });
    app.preferences.contentfulSpaceId = "space.release";
    app.preferences.contentfulEnvironment = "preview.release";
    const output = app.request({ ...csrf, entryId: id });
    assert.equal(output.status, 200);
});

test("entry service: preserves opaque entry and model IDs in safe summaries", () => {
    const id = "entry.release/1?include=3";
    const type = "model.release-1";
    const app = server(() => {
        return result([entry(id, type, "Release")]);
    });
    app.preferences.contentfulSpaceId = "space.release";
    app.preferences.contentfulEnvironment = "preview.release";
    const output = app.request({ ...csrf, entryId: id });

    assert.deepEqual(output.data!.items, [summary(id, "Release", type)]);
});

test("entry service: preserves provider type IDs in schema filters", () => {
    const id = "entry.release/1?include=3";
    const type = "model.release-1";
    const app = server(() => {
        return result([entry(id, type, "Release")]);
    });
    app.preferences.contentfulSpaceId = "space.release";
    app.preferences.contentfulEnvironment = "preview.release";
    app.request({ ...csrf, entryId: id });

    assert.equal(app.metadataCalls[0].url.searchParams.get("sys.id[in]"), type);
});

test("entry service: encodes configured space and environment in the collection path", () => {
    const id = "entry.release/1?include=3";
    const type = "model.release-1";
    const app = server(() => {
        return result([entry(id, type, "Release")]);
    });
    app.preferences.contentfulSpaceId = "space.release";
    app.preferences.contentfulEnvironment = "preview.release";
    app.request({ ...csrf, entryId: id });

    assert.equal(app.calls[0].url.pathname, "/spaces/space.release/environments/preview.release/entries");
});
test("entry service: accepts free-text queries longer than 300 characters", () => {
    const query = `search.${"x".repeat(300)}`;
    const app = server(() => result());
    assert.equal(app.request({ ...csrf, q: query }).status, 200);
});

test("entry service: tries the complete opaque query as an exact ID first", () => {
    const query = `search.${"x".repeat(300)}`;
    const app = server(() => result());
    app.request({ ...csrf, q: query });
    assert.equal(app.calls[0].url.searchParams.get("sys.id"), query);
});

test("entry service: uses the complete long query in the catalog fallback", () => {
    const query = `search.${"x".repeat(300)}`;
    const app = server(() => result());
    app.request({ ...csrf, q: query });

    assert.equal(app.calls[1].url.searchParams.get("query"), query);
});

// HTTP collection/query contracts stay at the real adapter/service boundary.
test("entry service: exact ID lookup encodes only sys.id and disables linked entries", () => {
    const app = server(() => result([entry("entry1")]));
    app.request({ ...csrf, entryId: "entry1" });
    assert.deepEqual(Object.fromEntries(app.calls[0].url.searchParams), {
        "sys.id": "entry1",
        include: "0",
        limit: "1",
        skip: "0",
    });
});
test("entry service: text search preserves query text without adding preview or model filters", () => {
    const app = server();
    app.request({ ...csrf, q: "summer & preview=true" });
    assert.deepEqual(Object.fromEntries(app.calls[1].url.searchParams), {
        query: "summer & preview=true",
        include: "0",
        limit: "25",
        skip: "0",
    });
});
test("entry service: recent listing requests the bounded published collection in update order", () => {
    const app = server();
    app.request({ ...csrf, q: "  " });
    assert.deepEqual(Object.fromEntries(app.calls[0].url.searchParams), {
        include: "0",
        limit: "100",
        skip: "0",
        order: "-sys.updatedAt,sys.id",
    });
});
test("entry service: schema lookup requests only types appearing in returned entries", () => {
    const app = server(() => result([entry("saved")]));
    app.request({ ...csrf, entryId: "saved" });
    assert.deepEqual(Object.fromEntries(app.metadataCalls[0].url.searchParams), {
        "sys.id[in]": "featurePanel",
        limit: "100",
        skip: "0",
    });
});
test("entry service: opaque saved IDs remain encoded query values", () => {
    const id = "entry.release/1?include=3";
    const app = server(() => result([entry(id)]));
    app.request({ ...csrf, entryId: id });
    assert.deepEqual(Object.fromEntries(app.calls[0].url.searchParams), {
        "sys.id": id,
        include: "0",
        limit: "1",
        skip: "0",
    });
});
for (const preference of ["contentfulSpaceId", "contentfulCdaToken"]) {
    test(`entry service: missing ${preference} returns HTTP 502`, () => {
        const app = server();
        app.preferences[preference] = "";
        assert.equal(app.request({ ...csrf, q: "sale" }).status, 502);
    });
    test(`entry service: missing ${preference} prevents upstream access`, () => {
        const app = server();
        app.preferences[preference] = "";
        app.request({ ...csrf, q: "sale" });
        assert.equal(app.calls.length, 0);
    });
}
for (const [condition, outcome] of [
    ["provider rejection", { ok: false, error: 401, errorMessage: "Bearer secret" }],
    ["invalid provider pagination", result([], -1)],
] as const) {
    test(`entry service: ${condition} returns HTTP 502`, () => {
        const app = server(() => outcome);
        assert.equal(app.request({ ...csrf, q: "sale" }).status, 502);
    });
    test(`entry service: ${condition} never falls back to text search`, () => {
        const app = server(() => outcome);
        app.request({ ...csrf, q: "sale" });
        assert.equal(app.calls.length, 1);
    });
    test(`entry service: ${condition} does not disclose provider errors`, () => {
        const app = server(() => outcome);
        const response = app.request({ ...csrf, q: "sale" });
        assert.equal(JSON.stringify([response, app.logs]).includes("Bearer secret"), false);
    });
}
for (const q of ["a", "a b", "!!", "a - b"]) {
    test(`entry service: short query ${JSON.stringify(q)} returns an empty page after an exact miss`, () => {
        const app = server();
        assert.deepEqual(app.request({ ...csrf, q }).data, page());
    });
    test(`entry service: short query ${JSON.stringify(q)} never enumerates the catalog`, () => {
        const app = server();
        app.request({ ...csrf, q });
        assert.equal(app.calls.length, 1);
    });
}
test("entry service: empty mapping configuration does not suppress published-entry search", () => {
    const app = server();
    app.preferences.contentfulContentMappings = "{}";
    app.request({ ...csrf, q: "sale" });
    assert.equal(app.calls.length, 2);
});
