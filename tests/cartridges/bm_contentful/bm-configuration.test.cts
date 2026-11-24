import { credentialTargets } from "./helpers/credential-targets.fixture.cjs";
import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import fs = require("node:fs");
import path = require("node:path");
import { cartridge, resource, parameters, mockSite, repositoryRoot } from "../../helpers/typed-cartridge.cjs";
const numericSettings = [
    { id: "contentfulReferenceDepth", minimum: 0, maximum: 10, fallback: 3 },
    { id: "contentfulFetchRetries", minimum: 0, maximum: 3, fallback: 2 },
    { id: "contentfulFetchTimeoutMs", minimum: 1, maximum: 30000, fallback: 4000 },
] as const;

function configuration(translations: Parameters<typeof resource>[0] = {}) {
    let token = 0;
    return cartridge({
        ...credentialTargets(),
        "dw/web/Resource": resource(translations),
        "dw/web/CSRFProtection": { getTokenName: () => "csrf", generateToken: () => `fresh-${++token}` },
    }).load("configuration");
}

function selectedSite(values: Record<string, unknown> = {}) {
    return mockSite({ getID: () => "merchant-A", getPreferences: () => ({ getCustom: () => values }) });
}

describe("configuration.SETTINGS metadata contract", () => {
    test("defines exactly the installed preference IDs", () => {
        const metadata = fs.readFileSync(
            path.join(repositoryRoot, "dist/package/impex/install/meta/system-objecttype-extensions.xml"),
            "utf8",
        );
        const ids = Array.from(metadata.matchAll(/attribute-definition attribute-id="([^"]+)"/g), (match) => match[1]);
        assert.deepEqual(Array.from(configuration().SETTINGS, (item) => item.id).sort(), ids.sort());
    });
});

describe("configuration.formValues", () => {
    for (const [label, value] of [
        ["missing", undefined],
        ["null", null],
    ] as const) {
        test(`uses the configured fallback for a ${label} environment`, () => {
            const field = configuration()
                .formValues({ contentfulEnvironment: value })
                .find((item) => item.id === "contentfulEnvironment")!;
            assert.equal(field.value, "master");
        });
    }
    test("uses an empty-string fallback for an unset space ID", () => {
        const field = configuration()
            .formValues({ contentfulSpaceId: null })
            .find((item) => item.id === "contentfulSpaceId")!;
        assert.equal(field.value, "");
    });
    test("preserves a saved zero rather than applying a numeric fallback", () => {
        const field = configuration()
            .formValues({ contentfulFetchRetries: 0 })
            .find((item) => item.id === "contentfulFetchRetries")!;
        assert.equal(field.value, 0);
    });
    test("preserves an explicitly saved empty environment", () => {
        const field = configuration()
            .formValues({ contentfulEnvironment: "" })
            .find((item) => item.id === "contentfulEnvironment")!;
        assert.equal(field.value, "");
    });
    for (const property of ["label", "help"] as const) {
        test(`localizes each field's ${property} for the request`, () => {
            const api = configuration({
                contentfulManagement: { [`field.contentfulSpaceId.${property}`]: "Localized" },
            });
            assert.equal(api.formValues({}).find((field) => field.id === "contentfulSpaceId")![property], "Localized");
        });
    }
});

describe("configuration.parseSubmission", () => {
    for (const [id, expected] of [
        ["contentfulEnvironment", "master"],
        ["contentfulHost", "cdn.contentful.com"],
    ] as const) {
        test(`defaults an empty ${id}`, () => {
            assert.equal(configuration().parseSubmission(parameters())[id], expected);
        });
    }
    for (const setting of numericSettings) {
        test(`defaults an omitted ${setting.id}`, () => {
            assert.equal(configuration().parseSubmission(parameters())[setting.id], setting.fallback);
        });
        for (const [label, value] of [
            ["minimum", setting.minimum],
            ["maximum", setting.maximum],
        ] as const) {
            test(`accepts the ${label} for ${setting.id}`, () => {
                assert.equal(configuration().parseSubmission(parameters({ [setting.id]: value }))[setting.id], value);
            });
        }
        for (const [label, input] of [
            ["below minimum", String(setting.minimum - 1)],
            ["above maximum", String(setting.maximum + 1)],
            ["fractional", "1.5"],
            ["NaN", "NaN"],
            ["infinite", "Infinity"],
        ] as const) {
            test(`rejects ${label} ${setting.id}`, () => {
                assert.throws(() => configuration().parseSubmission(parameters({ [setting.id]: input })), /must be/);
            });
        }
    }
    for (const input of ["1.0", "1e1", "+2"]) {
        test(`accepts integral reference depth written as ${input}`, () => {
            assert.equal(
                configuration().parseSubmission(parameters({ contentfulReferenceDepth: input }))
                    .contentfulReferenceDepth,
                Number(input),
            );
        });
    }
    for (const [id, value] of [
        ["contentfulSpaceId", "space-A"],
        ["contentfulEnvironment", "release_1"],
        ["contentfulHost", "delivery.example.test"],
        ["contentfulPreviewHost", "preview.example.test"],
    ] as const) {
        test(`preserves the native trimmed ${id} value`, () => {
            assert.equal(configuration().parseSubmission(parameters({ [id]: ` ${value} ` }))[id], value);
        });
    }
    test("ignores fields outside the configuration descriptor", () => {
        assert.equal(
            Object.hasOwn(
                configuration().parseSubmission(parameters({ contentfulContentMappings: "{invalid" })),
                "contentfulContentMappings",
            ),
            false,
        );
    });
    for (const field of ["contentfulSpaceId", "contentfulEnvironment"] as const) {
        for (const [label, value] of [
            ["punctuation", "release.1"],
            ["spaces and slash", "space / custom"],
            ["long ID", "a".repeat(129)],
        ] as const) {
            test(`preserves ${field} containing ${label}`, () => {
                assert.equal(configuration().parseSubmission(parameters({ [field]: value }))[field], value);
            });
        }
    }
});

describe("configuration.view", () => {
    test("reports the missing-site error", () => {
        assert.match(configuration().view(null).error, /Select a merchant site/);
    });
    test("omits CSRF data when no merchant site is selected", () => {
        assert.equal(configuration().view(null).csrf, undefined);
    });
    test("omits editable fields when no merchant site is selected", () => {
        assert.deepEqual(Array.from(configuration().view(null).fields), []);
    });
    test("identifies the selected merchant site", () => {
        assert.equal(configuration().view(selectedSite()).siteId, "merchant-A");
    });
    test("reads fields from the selected site's preferences", () => {
        const view = configuration().view(selectedSite({ contentfulSpaceId: "selected-space" }));
        assert.equal(view.fields.find((field) => field.id === "contentfulSpaceId")!.value, "selected-space");
    });
    test("returns the CSRF parameter name", () => {
        assert.equal(configuration().view(selectedSite()).csrf!.name, "csrf");
    });
    test("generates a fresh CSRF token on each view", () => {
        const api = configuration();
        const first = api.view(selectedSite()).csrf!.token;
        assert.notEqual(api.view(selectedSite()).csrf!.token, first);
    });
    test("does not mark an ordinary view as a completed save", () => {
        assert.equal(configuration().view(selectedSite()).saved, false);
    });
});

describe("site preview configuration", () => {
    for (const { name, id, expected } of [
        { name: "disabled inspector", id: "contentfulPreviewInspector", expected: false },
        { name: "automatic editor origin", id: "contentfulPreviewEditorOrigin", expected: "" },
    ]) {
        test(`defaults to ${name}`, () => {
            const fields = configuration().formValues({});
            assert.equal(fields.find((field) => field.id === id)!.value, expected);
        });
    }
    for (const { name, input, expected } of [
        { name: "checked", input: "true", expected: true },
        { name: "explicitly unchecked", input: "false", expected: false },
        { name: "omitted", input: "", expected: false },
    ]) {
        test(`parses ${name} inspector input`, () => {
            assert.equal(
                configuration().parseSubmission(parameters({ contentfulPreviewInspector: input }))
                    .contentfulPreviewInspector,
                expected,
            );
        });
    }
    test("rejects an unrecognized inspector input", () => {
        assert.throws(
            () => configuration().parseSubmission(parameters({ contentfulPreviewInspector: "on" })),
            /valid inspector/,
        );
    });
    test("accepts and trims a custom editor origin", () => {
        assert.equal(
            configuration().parseSubmission(
                parameters({ contentfulPreviewEditorOrigin: " https://editor.custom.test:8443 " }),
            ).contentfulPreviewEditorOrigin,
            "https://editor.custom.test:8443",
        );
    });
    for (const { name, origin } of [
        { name: "HTTP scheme", origin: "http://bad" },
        { name: "path", origin: "https://good/path" },
        { name: "credentials", origin: "https://user:pass@good" },
        { name: "query", origin: "https://good?x=1" },
        { name: "fragment", origin: "https://good#x" },
    ]) {
        test(`rejects an editor origin containing ${name}`, () => {
            assert.throws(
                () => configuration().parseSubmission(parameters({ contentfulPreviewEditorOrigin: origin })),
                /valid HTTPS editor origin/,
            );
        });
    }
    for (const { name, inspector, editorOrigin } of [
        { name: "enabled", inspector: true, editorOrigin: "https://one.test" },
        { name: "explicitly disabled", inspector: false, editorOrigin: "https://two.test" },
    ]) {
        test(`reads the selected site's ${name} inspector setting`, () => {
            const fields = configuration().view(
                selectedSite({ contentfulPreviewInspector: inspector, contentfulPreviewEditorOrigin: editorOrigin }),
            ).fields;
            assert.equal(fields.find((field) => field.id === "contentfulPreviewInspector")!.value, inspector);
        });
        test(`reads the selected site's editor origin with inspector ${name}`, () => {
            const fields = configuration().view(
                selectedSite({ contentfulPreviewInspector: inspector, contentfulPreviewEditorOrigin: editorOrigin }),
            ).fields;
            assert.equal(fields.find((field) => field.id === "contentfulPreviewEditorOrigin")!.value, editorOrigin);
        });
    }
});

for (const { name, expected, read } of [
    {
        name: "expiration",
        expected: 0,
        read: (result: { expires?: number; contentType?: string; body?: string }) => result.expires,
    },
    {
        name: "content type",
        expected: "application/json; charset=UTF-8",
        read: (result: { expires?: number; contentType?: string; body?: string }) => result.contentType,
    },
    {
        name: "encoded model",
        expected: '{"error":"<safe>","saved":false}',
        read: (result: { expires?: number; contentType?: string; body?: string }) => result.body,
    },
]) {
    test(`configuration.respond writes the JSON ${name}`, () => {
        const output: { expires?: number; contentType?: string; body?: string } = {};
        configuration().respond({ error: "<safe>", saved: false }, {
            setExpires: (value: number) => {
                output.expires = value;
            },
            setContentType: (value: string) => {
                output.contentType = value;
            },
            getWriter: () => ({
                print: (value: string) => {
                    output.body = value;
                },
            }),
        } as unknown as dw.system.Response);
        assert.equal(read(output), expected);
    });
}

test("configuration exposes native credential edit links using UUIDs", () => {
    const fields = configuration().credentialTargets(selectedSite());
    assert.equal(
        fields[0].url,
        "https://bm.example/ServiceCredential-DisplayDetails?ServiceCredentialUUID=delivery-uuid",
    );
});
test("configuration credential targets never serialize saved passwords", () => {
    assert.doesNotMatch(
        JSON.stringify(configuration().credentialTargets(selectedSite())),
        /saved-delivery|saved-preview/,
    );
});
test("configuration reports a missing site's credential without a native edit URL", () => {
    const api = cartridge({
        ...credentialTargets(),
        "dw/web/Resource": resource(),
        "dw/web/CSRFProtection": { getTokenName: () => "csrf", generateToken: () => "unused" },
        "int_contentful/cartridge/scripts/services/credentials": { get: () => null },
    }).load("configuration");
    assert.deepEqual(JSON.parse(JSON.stringify(api.credentialTargets(selectedSite()))), [
        { kind: "delivery", isSet: false, url: "" },
        { kind: "preview", isSet: false, url: "" },
    ]);
});
test("manual configuration ignores submitted Contentful API tokens", () => {
    const result = configuration().parseSubmission(
        parameters({ contentfulCdaToken: "private", contentfulPreviewToken: "private" }),
    );
    assert.doesNotMatch(JSON.stringify(result), /private|contentfulCdaToken|contentfulPreviewToken/);
});

for (const id of ["contentfulPreviewSecret", "contentfulPreviewSecretClear"]) {
    test(`manual configuration ignores the retired ${id} parameter`, () => {
        const result = configuration().parseSubmission(parameters({ [id]: "private-access-secret" }));
        assert.equal(Object.hasOwn(result, id), false);
    });
}
test("normal configuration never exposes an unrecognized saved preview secret", () => {
    const view = configuration().view(selectedSite({ contentfulPreviewSecret: "private-access-secret" }));
    assert.doesNotMatch(JSON.stringify(view), /private-access-secret/);
});
