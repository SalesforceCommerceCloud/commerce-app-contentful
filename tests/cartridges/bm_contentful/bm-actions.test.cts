import { describe, test } from "node:test";
import assert = require("node:assert/strict");
import { parameters } from "../../helpers/typed-cartridge.cjs";
import { actions, plain } from "./helpers/action.fixture.cjs";

describe("ConfigurationStart.execute", () => {
    test("passes the selected site to the configuration view", () => {
        const h = actions();
        h.action("ConfigurationStart");
        assert.deepEqual(h.calls.views, [h.selected]);
    });
    test("publishes the configuration collaborator's view", () => {
        const h = actions();
        assert.equal(h.action("ConfigurationStart").ContentfulManagement, h.view);
    });
    test("passes an unavailable site through to the configuration view", () => {
        const h = actions({ selected: null });
        h.action("ConfigurationStart");
        assert.deepEqual(h.calls.views, [null]);
    });
});

describe("ConfigurationSave.execute", () => {
    const denied = [
        { name: "a non-POST request", method: "GET", csrf: true, selected: undefined },
        { name: "failed CSRF validation", method: "POST", csrf: false, selected: undefined },
        { name: "an unavailable selected site", method: "POST", csrf: true, selected: null },
    ] as const;
    for (const row of denied) {
        test(`does not parse settings for ${row.name}`, () => {
            const h = actions(row);
            h.action("ConfigurationSave", { ...h.request, httpMethod: row.method });
            assert.deepEqual(h.calls.parse, []);
        });
        test(`does not write preferences for ${row.name}`, () => {
            const h = actions(row);
            h.action("ConfigurationSave", { ...h.request, httpMethod: row.method });
            assert.deepEqual(h.calls.writes, []);
        });
        test(`keeps the saved flag false for ${row.name}`, () => {
            const h = actions(row);
            assert.equal(
                h.action("ConfigurationSave", { ...h.request, httpMethod: row.method }).ContentfulManagement.saved,
                false,
            );
        });
    }
    for (const row of denied.filter((row) => row.selected !== null)) {
        test(`shows a fixed request error for ${row.name}`, () => {
            const h = actions(row);
            assert.match(
                h.action("ConfigurationSave", { ...h.request, httpMethod: row.method }).ContentfulManagement.error,
                /request/i,
            );
        });
    }
    test("preserves the site-selection error when no merchant is selected", () => {
        const h = actions({ selected: null });
        assert.equal(h.action("ConfigurationSave").ContentfulManagement.error, "Select a merchant site");
    });
    test("parses the native request parameter map", () => {
        const h = actions();
        h.action("ConfigurationSave", h.request);
        assert.deepEqual(h.calls.parse, [h.request.httpParameterMap]);
    });
    test("writes the parsed values for the selected site", () => {
        const h = actions();
        h.action("ConfigurationSave", h.request);
        assert.deepEqual(h.calls.writes, [[h.selected, h.values]]);
    });
    test("ignores a site identifier submitted by the browser", () => {
        const h = actions();
        h.action("ConfigurationSave", { ...h.request, httpParameterMap: parameters({ SelectedSiteID: "other-site" }) });
        assert.equal(h.calls.writes[0][0], h.selected);
    });
    test("rebuilds the view after parsing and verified persistence", () => {
        const h = actions();
        h.action("ConfigurationSave", h.request);
        assert.deepEqual(h.calls.order, ["parse", "write", "view"]);
    });
    test("rebuilds the view for the selected site", () => {
        const h = actions();
        h.action("ConfigurationSave", h.request);
        assert.deepEqual(h.calls.views, [h.selected]);
    });
    test("sets the saved flag after a successful write", () => {
        const h = actions();
        assert.equal(h.action("ConfigurationSave", h.request).ContentfulManagement.saved, true);
    });
    test("passes parsed preference values to persistence unchanged", () => {
        const values = {
            contentfulEnvironment: "release",
            contentfulPreviewInspector: false,
            contentfulReferenceDepth: 0,
        };
        const h = actions({ values });
        h.action("ConfigurationSave", h.request);
        assert.equal(h.calls.writes[0][1], values);
    });
    test("does not write after a parser validation error", () => {
        const h = actions({ parseError: new Error("Fixed validation message") });
        h.action("ConfigurationSave", h.request);
        assert.deepEqual(h.calls.writes, []);
    });
    test("shows the parser's fixed localized validation error", () => {
        const h = actions({ parseError: new Error("Fixed validation message") });
        assert.equal(h.action("ConfigurationSave", h.request).ContentfulManagement.error, "Fixed validation message");
    });
    test("records only safe parser-error metadata", () => {
        const h = actions({ parseError: new Error("Fixed validation message") });
        h.action("ConfigurationSave", h.request);
        assert.deepEqual(plain(h.calls.logs), [
            ["warn", "management.configuration_input_invalid", { errorType: "Error" }],
        ]);
    });
    test("does not mark a failed preference write as saved", () => {
        const h = actions({ writeError: new Error("private upstream exception") });
        assert.equal(h.action("ConfigurationSave", h.request).ContentfulManagement.saved, false);
    });
    test("shows fixed recovery guidance after a preference write fails", () => {
        const h = actions({ writeError: new Error("private upstream exception") });
        assert.match(h.action("ConfigurationSave", h.request).ContentfulManagement.error, /could not be saved/);
    });
    test("records only safe preference-write error metadata", () => {
        const h = actions({ writeError: new Error("private upstream exception") });
        h.action("ConfigurationSave", h.request);
        assert.deepEqual(plain(h.calls.logs), [
            ["warn", "management.configuration_write_failed", { errorType: "Error" }],
        ]);
    });
    test("refreshes the view after a preference write fails", () => {
        const h = actions({ writeError: new Error("private upstream exception") });
        h.action("ConfigurationSave", h.request);
        assert.deepEqual(h.calls.views, [h.selected]);
    });
});

test("ConfigurationSave returns the same authorized view through JSON", () => {
    const h = actions();
    const view = h.action("ConfigurationSave", h.request).ContentfulManagement;
    assert.equal(h.calls.responses[0], view);
});

describe("ConfigurationData.execute", () => {
    const rows = [
        {
            name: "unauthenticated browser",
            authenticated: false,
            method: "GET",
            xhr: true,
            selected: undefined,
            status: 403,
        },
        { name: "non-GET request", authenticated: true, method: "POST", xhr: true, selected: undefined, status: 403 },
        { name: "non-XHR request", authenticated: true, method: "GET", xhr: false, selected: undefined, status: 403 },
        {
            name: "unavailable merchant site",
            authenticated: true,
            method: "GET",
            xhr: true,
            selected: null,
            status: 400,
        },
        { name: "authorized request", authenticated: true, method: "GET", xhr: true, selected: undefined, status: 200 },
    ] as const;
    function run(row: (typeof rows)[number]) {
        const h = actions(row);
        const response = { status: 200, expires: undefined as number | undefined };
        const output = h.action(
            "ConfigurationData",
            { httpMethod: row.method, httpHeaders: { get: () => (row.xhr ? "XMLHttpRequest" : "") } },
            {
                setStatus: (status: number) => {
                    response.status = status;
                },
                setExpires: (expires: number) => {
                    response.expires = expires;
                },
            },
            { userAuthenticated: row.authenticated },
        );
        return { h, response, view: output.ContentfulManagement };
    }
    for (const row of rows) {
        test(`responds with the action view for ${row.name}`, () => {
            const { h, view } = run(row);
            assert.equal(h.calls.responses[0], view);
        });
        test(`returns HTTP ${row.status} for ${row.name}`, () => {
            assert.equal(run(row).response.status, row.status);
        });
        test(`disables expiration for ${row.name}`, () => {
            assert.equal(run(row).response.expires, 0);
        });
        test(`does not write settings for ${row.name}`, () => {
            assert.deepEqual(run(row).h.calls.writes, []);
        });
    }
    for (const row of rows.slice(0, 3)) {
        test(`omits CSRF data for ${row.name}`, () => {
            assert.equal(run(row).view.csrf, null);
        });
        test(`does not resolve a merchant for ${row.name}`, () => {
            assert.equal(run(row).h.calls.site, 0);
        });
    }
    for (const row of rows.slice(3)) {
        test(`passes the selected site to the view for ${row.name}`, () => {
            const { h } = run(row);
            assert.deepEqual(h.calls.views, [h.selected]);
        });
    }
    test("publishes the collaborator's fresh view on an authorized request", () => {
        const { h, view } = run(rows[4]);
        assert.equal(view, h.view);
    });
});

describe("StatusStart.execute", () => {
    test("returns site-selection guidance when no merchant is selected", () => {
        const h = actions({ selected: null });
        assert.match(h.action("StatusStart").ContentfulManagement.error, /Select a merchant site/);
    });
    test("skips probes when no merchant is selected", () => {
        const h = actions({ selected: null });
        h.action("StatusStart");
        assert.deepEqual(h.calls.probes, []);
    });
    test("identifies the page as Status", () => {
        const h = actions();
        assert.equal(h.action("StatusStart").ContentfulManagement.page, "Status");
    });
    test("exposes the selected site identifier", () => {
        const h = actions();
        assert.equal(h.action("StatusStart").ContentfulManagement.siteId, "selected-site");
    });
    for (const [name, preferences, expected] of [
        ["configured", { contentfulEnvironment: "release" }, "release"],
        ["missing", {}, "master"],
        ["blank", { contentfulEnvironment: "" }, "master"],
    ] as const) {
        test(`uses the ${name} environment value`, () => {
            const h = actions({ preferences });
            assert.equal(h.action("StatusStart").ContentfulManagement.environment, expected);
        });
    }
    for (const [name, preferences, expected] of [
        ["configured", { contentfulSpaceId: "space" }, "space"],
        ["missing", {}, "Not Configured"],
    ] as const) {
        test(`reports the ${name} space`, () => {
            const h = actions({ preferences });
            assert.equal(h.action("StatusStart").ContentfulManagement.spaceId, expected);
        });
    }
    for (const [key, flag] of [
        ["delivery", "deliveryKeySet"],
        ["preview", "previewKeySet"],
    ] as const) {
        test(`${flag} reports missing ${key}`, () => {
            const h = actions({ keys: { [key]: "" } });
            assert.equal(h.action("StatusStart").ContentfulManagement[flag], false);
        });

        test(`${flag} reports configured ${key}`, () => {
            const h = actions({ keys: { [key]: "private-key" } });
            assert.equal(h.action("StatusStart").ContentfulManagement[flag], true);
        });
    }
    test("delegates both API probes to the selected site", () => {
        const h = actions();
        h.action("StatusStart");
        assert.deepEqual(h.calls.probes, [
            [h.selected, false],
            [h.selected, true],
        ]);
    });
    test("publishes the independent probe results", () => {
        const h = actions();
        assert.deepEqual(plain(h.action("StatusStart").ContentfulManagement.connections), [
            { mode: "Delivery", state: "connected", detail: "Connected" },
            { mode: "Preview", state: "connected", detail: "Connected" },
        ]);
    });
    test("omits configuration form fields", () => {
        const h = actions();
        assert.equal(h.action("StatusStart").ContentfulManagement.fields, undefined);
    });
});

describe("PickerStart.execute", () => {
    for (const { name, message, expected } of [
        {
            name: "link inside the sentence",
            message: "Grant access under {0} for this site.",
            expected: ["Grant access under ", " for this site."],
        },
        {
            name: "translated link at the beginning",
            message: "{0} öffnen und Berechtigungen zuweisen.",
            expected: ["", " öffnen und Berechtigungen zuweisen."],
        },
        { name: "translated link at the end", message: "Ouvrez {0}", expected: ["Ouvrez ", ""] },
    ]) {
        test(`splits localized permission instructions with ${name}`, () => {
            const h = actions({ translations: { contentfulManagement: { "picker.permissions": message } } });
            assert.deepEqual(plain(h.action("PickerStart").ContentfulManagement.permissionParts), expected);
        });
    }
    test("retains permission instructions when no merchant site is selected", () => {
        const h = actions({
            selected: null,
            translations: { contentfulManagement: { "picker.permissions": "Grant {0} access." } },
        });
        assert.deepEqual(plain(h.action("PickerStart").ContentfulManagement.permissionParts), ["Grant ", " access."]);
    });
    test("returns site-selection guidance when no merchant is selected", () => {
        const h = actions({ selected: null });
        assert.match(h.action("PickerStart").ContentfulManagement.error, /Select a merchant site/);
    });
    test("identifies the page as Picker", () => {
        const h = actions();
        assert.equal(h.action("PickerStart").ContentfulManagement.page, "Picker");
    });
    test("exposes the selected site identifier", () => {
        const h = actions();
        assert.equal(h.action("PickerStart").ContentfulManagement.siteId, "selected-site");
    });
    const rows = [
        {
            name: "default US host",
            preferences: { contentfulSpaceId: "space" },
            expected: "https://app.contentful.com/spaces/space/environments/master/content_types",
        },
        {
            name: "EU host",
            preferences: { contentfulSpaceId: "space", contentfulHost: "cdn.eu.contentful.com" },
            expected: "https://app.eu.contentful.com/spaces/space/environments/master/content_types",
        },
        {
            name: "custom API host",
            preferences: { contentfulSpaceId: "space", contentfulHost: "api.custom.example" },
            expected: "https://app.contentful.com/spaces/space/environments/master/content_types",
        },
        {
            name: "encoded identifiers",
            preferences: { contentfulSpaceId: "space/branch", contentfulEnvironment: "preview branch" },
            expected: "https://app.contentful.com/spaces/space%2Fbranch/environments/preview%20branch/content_types",
        },
        {
            name: "blank environment",
            preferences: { contentfulSpaceId: "space", contentfulEnvironment: "" },
            expected: "https://app.contentful.com/spaces/space/environments/master/content_types",
        },
    ];
    for (const row of rows) {
        test(`builds the content-model URL for ${row.name}`, () => {
            const h = actions({ preferences: row.preferences });
            assert.equal(h.action("PickerStart").ContentfulManagement.contentModelsUrl, row.expected);
        });
    }
    test("omits a content-model URL when the space is missing", () => {
        const h = actions();
        assert.equal(h.action("PickerStart").ContentfulManagement.contentModelsUrl, undefined);
    });
    test("omits configuration form fields", () => {
        const h = actions();
        assert.equal(h.action("PickerStart").ContentfulManagement.fields, undefined);
    });
});

for (const row of [
    {
        action: "GuidedSetupStart",
        method: "execute",
        arguments: (h: ReturnType<typeof actions>) => [h.request, h.response, h.session],
    },
    { action: "PickerSearch", method: "search", arguments: (h: ReturnType<typeof actions>) => [h.request, h.response] },
    { action: "PickerAssets", method: "assets", arguments: (h: ReturnType<typeof actions>) => [h.request, h.response] },
    { action: "PickerVideos", method: "videos", arguments: (h: ReturnType<typeof actions>) => [h.request, h.response] },
    {
        action: "PickerSession",
        method: "sessionToken",
        arguments: (h: ReturnType<typeof actions>) => [h.request, h.response],
    },
] as const) {
    describe(`${row.action}.execute`, () => {
        test("forwards the native request and response to its collaborator", () => {
            const h = actions();
            h.action(row.action, h.request, h.response, h.session);
            assert.deepEqual(h.calls.delegated, [[row.method, ...row.arguments(h)]]);
        });
        test("does not publish a page view for a direct JSON response", () => {
            const h = actions();
            assert.deepEqual(Object.keys(h.action(row.action, h.request, h.response, h.session)), []);
        });
    });
}

for (const action of ["StatusStart", "PickerStart"] as const) {
    test(`${action} never exposes native credential passwords in its view`, () => {
        const h = actions({ keys: { delivery: "private-delivery", preview: "private-preview" } });
        assert.doesNotMatch(JSON.stringify(h.action(action).ContentfulManagement), /private-delivery|private-preview/);
    });
}
