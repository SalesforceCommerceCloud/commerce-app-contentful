import assert = require("node:assert/strict");
import { describe, test } from "node:test";
import { harness, selection, read } from "./helpers/guided-setup.fixture.cjs";

type Options = Parameters<typeof harness>[0];
function connected(options: Options = {}) {
    const h = harness(options);
    h.connect();
    return h;
}
function saved(options: Options = {}) {
    const h = connected(options);
    const result = h.request("save", selection);
    return { h, result };
}
function rejectedSave(route: string, status: number) {
    const h = connected();
    h.reject(route, status);
    const result = h.request("save", { ...selection });
    return { h, result };
}
const safe = (value: unknown) => JSON.stringify(value);

describe("guidedSetup.execute request boundary", () => {
    {
        function denied() {
            const h = harness();

            return {
                h,
                result: h.request("connect", { personalAccessToken: "pat-secret", region: "us" }, "GET"),
            };
        }
        test(`returns request_denied for GET`, () => {
            assert.equal(denied().result.body.code, "request_denied");
        });
        test(`returns HTTP 403 for GET`, () => {
            assert.equal(denied().result.status, 403);
        });
        test(`makes no provider request for GET`, () => {
            assert.deepEqual(denied().h.calls, []);
        });
        test(`does not persist preferences for GET`, () => {
            assert.deepEqual(denied().h.writes, []);
        });
    }
    {
        function denied() {
            const h = harness();

            h.setCsrf(false);

            return {
                h,
                result: h.request("connect", { personalAccessToken: "pat-secret", region: "us" }, "POST"),
            };
        }
        test(`returns request_denied for invalid CSRF`, () => {
            assert.equal(denied().result.body.code, "request_denied");
        });
        test(`returns HTTP 403 for invalid CSRF`, () => {
            assert.equal(denied().result.status, 403);
        });
        test(`makes no provider request for invalid CSRF`, () => {
            assert.deepEqual(denied().h.calls, []);
        });
        test(`does not persist preferences for invalid CSRF`, () => {
            assert.deepEqual(denied().h.writes, []);
        });
    }
    {
        function denied() {
            const h = harness();

            h.session.userAuthenticated = false;
            return {
                h,
                result: h.request("connect", { personalAccessToken: "pat-secret", region: "us" }, "POST"),
            };
        }
        test(`returns request_denied for unauthenticated`, () => {
            assert.equal(denied().result.body.code, "request_denied");
        });
        test(`returns HTTP 403 for unauthenticated`, () => {
            assert.equal(denied().result.status, 403);
        });
        test(`makes no provider request for unauthenticated`, () => {
            assert.deepEqual(denied().h.calls, []);
        });
        test(`does not persist preferences for unauthenticated`, () => {
            assert.deepEqual(denied().h.writes, []);
        });
    }
    test("requires a selected merchant site", () => {
        const h = harness();
        h.setSite("missing");
        assert.equal(h.request("save", selection).body.code, "site_required");
    });
    test("rejects an unknown action before provider access", () => {
        const h = harness();
        h.request("unsupported");
        assert.deepEqual(h.calls, []);
    });
    test("returns HTTP 400 for an unsupported action", () => {
        assert.equal(harness().request("unsupported").status, 400);
    });
    for (const action of ["connect", "resume", "options", "save", "cancel"]) {
        test(`${action} responds as JSON`, () => {
            assert.equal(harness().request(action).contentType, "application/json");
        });
        test(`${action} disables native response caching`, () => {
            assert.equal(harness().request(action).expired, 0);
        });
    }
});

describe("guidedSetup.execute connect", () => {
    test("returns the connected state after a readable PAT probe", () => {
        assert.deepEqual(harness().connect().body, { connected: true });
    });
    test("performs one access probe before retaining the PAT", () => {
        const h = connected();
        assert.equal(h.calls.length, 1);
    });
    test("uses the submitted PAT as bearer credentials", () => {
        const h = connected();
        assert.equal(h.calls[0].headers.Authorization, "Bearer pat-secret");
    });
    test("stores the validated PAT in the private session", () => {
        const h = connected();
        assert.equal(JSON.parse(h.session.privacy.contentfulGuidedSetup!).token, "pat-secret");
    });
    test("does not return the PAT in the connection response", () => {
        assert.doesNotMatch(safe(harness().connect()), /pat-secret/);
    });
    test("records the selected merchant identity in the private flow", () => {
        const h = connected();
        assert.equal(JSON.parse(h.session.privacy.contentfulGuidedSetup!).siteId, "A");
    });
    test("sets the private flow expiry fifteen minutes ahead", () => {
        const h = connected();
        assert.equal(JSON.parse(h.session.privacy.contentfulGuidedSetup!).expires, 100000 + 15 * 60 * 1000);
    });
    for (const [name, token] of [
        ["empty", ""],
        ["CR", "token\rheader"],
        ["LF", "token\nheader"],
    ]) {
        function invalid() {
            const h = harness();
            const result = h.request("connect", {
                personalAccessToken: token,
                region: "us",
            });
            return { h, result };
        }
        test(`rejects a ${name} PAT`, () => {
            assert.equal(invalid().result.status, 400);
        });
        test(`does not send a ${name} PAT to a provider`, () => {
            assert.deepEqual(invalid().h.calls, []);
        });
        test(`does not retain a ${name} PAT`, () => {
            assert.equal(invalid().h.session.privacy.contentfulGuidedSetup, null);
        });
    }
    {
        function malformed() {
            const h = harness({
                provider: (url) => (url.pathname === "/spaces" ? {} : undefined),
            });
            return {
                h,
                result: h.request("connect", {
                    personalAccessToken: "malformed-probe-secret",
                    region: "us",
                }),
            };
        }
        test(`rejects a successful PAT response with missing collection`, () => {
            assert.equal(malformed().result.status, 400);
        });
        test(`does not retain the PAT after missing collection`, () => {
            assert.equal(malformed().h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`does not save preferences after missing collection`, () => {
            assert.deepEqual(malformed().h.writes, []);
        });
        test(`keeps credential values out of diagnostics after missing collection`, () => {
            const { h, result } = malformed();
            assert.doesNotMatch(safe({ result, logs: h.logs }), /malformed-probe-secret/);
        });
    }
    {
        function malformed() {
            const h = harness({
                provider: (url) => (url.pathname === "/spaces" ? { items: "wrong", total: 0 } : undefined),
            });
            return {
                h,
                result: h.request("connect", {
                    personalAccessToken: "malformed-probe-secret",
                    region: "us",
                }),
            };
        }
        test(`rejects a successful PAT response with non-array items`, () => {
            assert.equal(malformed().result.status, 400);
        });
        test(`does not retain the PAT after non-array items`, () => {
            assert.equal(malformed().h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`does not save preferences after non-array items`, () => {
            assert.deepEqual(malformed().h.writes, []);
        });
        test(`keeps credential values out of diagnostics after non-array items`, () => {
            const { h, result } = malformed();
            assert.doesNotMatch(safe({ result, logs: h.logs }), /malformed-probe-secret/);
        });
    }
    {
        function malformed() {
            const h = harness({
                provider: (url) => (url.pathname === "/spaces" ? { items: [], total: -1 } : undefined),
            });
            return {
                h,
                result: h.request("connect", {
                    personalAccessToken: "malformed-probe-secret",
                    region: "us",
                }),
            };
        }
        test(`rejects a successful PAT response with negative total`, () => {
            assert.equal(malformed().result.status, 400);
        });
        test(`does not retain the PAT after negative total`, () => {
            assert.equal(malformed().h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`does not save preferences after negative total`, () => {
            assert.deepEqual(malformed().h.writes, []);
        });
        test(`keeps credential values out of diagnostics after negative total`, () => {
            const { h, result } = malformed();
            assert.doesNotMatch(safe({ result, logs: h.logs }), /malformed-probe-secret/);
        });
    }
    {
        function malformed() {
            const h = harness({
                provider: (url) => (url.pathname === "/spaces" ? { items: [], total: "0" } : undefined),
            });
            return {
                h,
                result: h.request("connect", {
                    personalAccessToken: "malformed-probe-secret",
                    region: "us",
                }),
            };
        }
        test(`rejects a successful PAT response with string total`, () => {
            assert.equal(malformed().result.status, 400);
        });
        test(`does not retain the PAT after string total`, () => {
            assert.equal(malformed().h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`does not save preferences after string total`, () => {
            assert.deepEqual(malformed().h.writes, []);
        });
        test(`keeps credential values out of diagnostics after string total`, () => {
            const { h, result } = malformed();
            assert.doesNotMatch(safe({ result, logs: h.logs }), /malformed-probe-secret/);
        });
    }
    {
        function replacement() {
            const h = connected();

            const result = h.request("connect", {
                personalAccessToken: "new-secret",
                region: "foreign",
            });
            return { h, result };
        }
        test(`fails a replacement connection for unsupported region`, () => {
            assert.equal(replacement().result.status, 400);
        });
        test(`discards the previous session PAT for unsupported region`, () => {
            assert.equal(replacement().h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`does not disclose the replacement PAT for unsupported region`, () => {
            const { h, result } = replacement();
            assert.doesNotMatch(safe({ result, logs: h.logs }), /new-secret/);
        });
    }
    {
        function replacement() {
            const h = connected();

            h.reject("/spaces");
            const result = h.request("connect", {
                personalAccessToken: "new-secret",
                region: "us",
            });
            return { h, result };
        }
        test(`fails a replacement connection for denied probe`, () => {
            assert.equal(replacement().result.status, 400);
        });
        test(`discards the previous session PAT for denied probe`, () => {
            assert.equal(replacement().h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`does not disclose the replacement PAT for denied probe`, () => {
            const { h, result } = replacement();
            assert.doesNotMatch(safe({ result, logs: h.logs }), /new-secret/);
        });
    }
});

describe("guidedSetup.execute session lifetime", () => {
    {
        function unavailable() {
            const h = connected();

            h.setSite("B");

            return h;
        }
        test(`resume reports disconnected for changed site`, () => {
            assert.equal(unavailable().request("resume").body.connected, false);
        });
        test(`save reports setup_expired for changed site`, () => {
            assert.equal(unavailable().request("save", selection).body.code, "setup_expired");
        });
        test(`clears the private PAT when resuming changed site`, () => {
            const h = unavailable();
            h.request("resume");
            assert.equal(h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`does not save preferences for changed site`, () => {
            const h = unavailable();
            h.request("save", selection);
            assert.deepEqual(h.writes, []);
        });
    }
    {
        function unavailable() {
            const h = connected();

            h.advance(15 * 60 * 1000);
            return h;
        }
        test(`resume reports disconnected for expired`, () => {
            assert.equal(unavailable().request("resume").body.connected, false);
        });
        test(`save reports setup_expired for expired`, () => {
            assert.equal(unavailable().request("save", selection).body.code, "setup_expired");
        });
        test(`clears the private PAT when resuming expired`, () => {
            const h = unavailable();
            h.request("resume");
            assert.equal(h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`does not save preferences for expired`, () => {
            const h = unavailable();
            h.request("save", selection);
            assert.deepEqual(h.writes, []);
        });
    }
    {
        function unavailable() {
            const h = harness();

            return h;
        }
        test(`resume reports disconnected for missing flow`, () => {
            assert.equal(unavailable().request("resume").body.connected, false);
        });
        test(`save reports setup_expired for missing flow`, () => {
            assert.equal(unavailable().request("save", selection).body.code, "setup_expired");
        });
        test(`clears the private PAT when resuming missing flow`, () => {
            const h = unavailable();
            h.request("resume");
            assert.equal(h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`does not save preferences for missing flow`, () => {
            const h = unavailable();
            h.request("save", selection);
            assert.deepEqual(h.writes, []);
        });
    }
    test("cancel acknowledges with an empty JSON object", () => {
        const h = connected();
        assert.deepEqual(h.request("cancel").body, {});
    });
    test("cancel clears the temporary PAT", () => {
        const h = connected();
        h.request("cancel");
        assert.equal(h.session.privacy.contentfulGuidedSetup, null);
    });
    test("cancel prevents a later save", () => {
        const h = connected();
        h.request("cancel");
        assert.equal(h.request("save", selection).status, 400);
    });
    test("cancel never revokes a Contentful token", () => {
        const h = connected();
        h.request("cancel");
        assert.equal(
            h.calls.every((call) => call.method === "GET"),
            true,
        );
    });
});

describe("guidedSetup.execute discovery", () => {
    function options() {
        const h = harness();
        h.connect({ region: "eu" });
        const result = h.request("options", { spaceId: "space" });
        return { h, result };
    }
    test("returns space labels with provider IDs", () => {
        const h = connected();
        assert.deepEqual(h.request("resume").body.spaces, [{ id: "space", label: "My space" }]);
    });
    test("does not discover API keys while resuming spaces", () => {
        const h = connected();
        h.request("resume");
        assert.equal(
            h.calls.some((call) => call.url.includes("api_keys")),
            false,
        );
    });
    test("requests keys, aliases and environments only for the selected space", () => {
        const { h } = options();
        assert.equal(h.calls.length, 4);
    });
    test("returns only safe API-key choices", () => {
        assert.deepEqual(options().result.body.keys, [
            {
                id: "key",
                spaceId: "space",
                label: "Production",
                environments: ["master", "release"],
            },
        ]);
    });
    test("omits aliased environments from the concrete environment choices", () => {
        assert.deepEqual(options().result.body.environments, [
            { id: "release", label: "Main (release)" },
            { id: "blocked", label: "Not enabled (blocked)" },
        ]);
    });
    test("returns aliases as stable ID choices", () => {
        assert.deepEqual(options().result.body.aliases, [{ id: "master", label: "master" }]);
    });
    test("does not return discovery credential values", () => {
        assert.doesNotMatch(safe(options().result.body), /secret/);
    });
    test("does not retain discovered API-key credentials in the session", () => {
        assert.doesNotMatch(options().h.session.privacy.contentfulGuidedSetup!, /hidden-secret/);
    });
    test("uses the EU management endpoint for EU discovery", () => {
        assert.equal(
            options().h.calls.every((call) => call.url.startsWith("https://api.eu.contentful.com/")),
            true,
        );
    });
    test("uses the provider ID when a space has no name", () => {
        const h = connected({
            provider: () => ({ items: [{ sys: { id: "unnamed" } }], total: 1 }),
        });
        assert.deepEqual(h.request("resume").body.spaces, [{ id: "unnamed", label: "unnamed" }]);
    });
    function paginated() {
        const key = (id: string) => ({
            sys: { id },
            name: id,
            accessToken: "never-copy-secret",
            environments: [{ sys: { id: "master" } }],
        });
        const h = connected({
            provider(url) {
                if (url.pathname === "/spaces") {
                    return {
                        total: 2,
                        items: [
                            { sys: { id: "space" }, name: "One" },
                            { sys: { id: "other" }, name: "Two" },
                        ],
                    };
                }
                if (url.pathname === "/spaces/space/api_keys") {
                    return {
                        total: 1001,
                        items:
                            url.searchParams.get("skip") === "0"
                                ? Array.from({ length: 1000 }, (_, i) => key(`key-${i}`))
                                : [key("last-key")],
                    };
                }
            },
        });
        const result = h.request("options", { spaceId: "space" });
        return { h, result };
    }
    test("space discovery returns every available space", () => {
        const { h } = paginated();
        assert.equal(h.request("resume").body.spaces!.length, 2);
    });
    test("paginates API-key choices beyond the first collection page", () => {
        assert.equal(paginated().result.body.keys!.length, 1001);
    });
    test("includes the final API key after pagination", () => {
        assert.equal(paginated().result.body.keys!.at(-1)!.id, "last-key");
    });
    test("does not discover another space's API keys", () => {
        assert.equal(
            paginated().h.calls.some((call) => call.url.includes("/spaces/other/")),
            false,
        );
    });
    test("does not serialize paginated API-key credentials", () => {
        assert.doesNotMatch(safe(paginated().result), /never-copy-secret/);
    });
    test("does not retain paginated key choices in the private PAT session", () => {
        assert.doesNotMatch(paginated().h.session.privacy.contentfulGuidedSetup!, /last-key/);
    });
    for (const [name, page] of [
        ["non-array items", { items: {}, total: 1 }],
        ["incomplete collection", { items: [], total: 1 }],
        ["fractional total", { items: [], total: 1.5 }],
    ] as const) {
        function malformed() {
            const h = connected({
                provider: (url) => (url.searchParams.get("limit") === "1000" ? page : undefined),
            });
            return { h, result: h.request("resume") };
        }
        test(`reports spaces_failed for ${name}`, () => {
            assert.equal(malformed().result.body.code, "spaces_failed");
        });
        test(`does not write preferences for discovery ${name}`, () => {
            assert.deepEqual(malformed().h.writes, []);
        });
    }
    test("stops collection pagination that cannot finish within ten pages", () => {
        const h = connected({
            provider: () => ({ items: [{ sys: { id: "space" } }], total: 10001 }),
        });
        h.request("resume");
        assert.equal(h.calls.length, 11);
    });
    test("reports spaces_failed when pagination exceeds its operational bound", () => {
        const h = connected({
            provider: () => ({ items: [{ sys: { id: "space" } }], total: 10001 }),
        });
        assert.equal(h.request("resume").body.code, "spaces_failed");
    });
    test("reports spaces_failed for a missing space-list resource", () => {
        const h = connected();
        h.reject("/spaces", 404);
        assert.equal(h.request("resume").body.code, "spaces_failed");
    });
});

const discoveryFailures = [
    ["resume", "/spaces", 401, "management_unauthorized"],
    ["resume", "/spaces", 403, "spaces_denied"],
    ["resume", "/spaces", 500, "spaces_failed"],
    ["resume", "/spaces", 429, "contentful_busy"],
    ...["/api_keys", "/environment_aliases", "/environments"].flatMap(
        (route) =>
            [
                ["options", route, 403, "options_denied"],
                ["options", route, 404, "space_unavailable"],
                ["options", route, 500, "options_failed"],
            ] as const,
    ),
] as const;
describe("guidedSetup.execute discovery failures", () => {
    for (const [action, route, status, code] of discoveryFailures) {
        function failure() {
            const h = connected();
            h.reject(route, status);
            return { h, result: h.request(action, { spaceId: "space" }) };
        }
        const name = `${action} ${route} HTTP ${status}`;
        test(`${name} returns HTTP 400`, () => {
            assert.equal(failure().result.status, 400);
        });
        test(`${name} returns ${code}`, () => {
            assert.equal(failure().result.body.code, code);
        });
        test(`${name} returns no discovery choices or credentials`, () => {
            const body = failure().result.body;
            assert.deepEqual([body.keys, body.spaces, body.snippet], [undefined, undefined, undefined]);
        });
        test(`${name} makes no preference writes`, () => {
            assert.deepEqual(failure().h.writes, []);
        });
        test(`${name} keeps raw credentials out of diagnostics`, () => {
            const { h, result } = failure();
            assert.doesNotMatch(safe({ result, logs: h.logs }), /secret/);
        });
    }
    for (const [action, route, status] of discoveryFailures.filter((row) => row[3] === "management_unauthorized")) {
        const name = `${action} ${route} HTTP ${status}`;
        function failure() {
            const h = connected();
            h.reject(route, status);
            return { h, result: h.request(action, { spaceId: "space" }) };
        }
        test(`${name} discards the private PAT`, () => {
            assert.equal(failure().h.session.privacy.contentfulGuidedSetup, null);
        });
        test(`${name} requires reconnecting after token invalidation`, () => {
            const { h } = failure();
            assert.equal(h.request("resume").body.connected, false);
        });
    }
    for (const [action, route, status] of discoveryFailures.filter((row) => row[3] !== "management_unauthorized")) {
        test(`${action} ${route} HTTP ${status} can be retried without reconnecting`, () => {
            const h = connected();
            h.reject(route, status);
            h.request(action, { spaceId: "space" });
            h.reject("");
            assert.equal(h.request(action, { spaceId: "space" }).status, 200);
        });
    }
});

const saveFailures: [string, number, string, RegExp][] = [
    ["/api_keys/key", 403, "key_unavailable", /could not be read/],
    ["/api_keys/key", 404, "key_unavailable", /could not be read/],
    ["/api_keys/key", 500, "key_failed", /could not/],
    ["/preview_api_keys/preview", 403, "key_unavailable", /API key pair/],
    ["/preview_api_keys/preview", 404, "key_unavailable", /API key pair/],
    ["/preview_api_keys/preview", 500, "key_failed", /could not/],
];
describe("guidedSetup.execute save failures", () => {
    for (const [route, status, code, guidance] of saveFailures) {
        const name = `${route} HTTP ${status}`;
        test(`${name} reports ${code}`, () => {
            assert.equal(rejectedSave(route, status).result.body.code, code);
        });
        test(`${name} returns HTTP 400`, () => {
            assert.equal(rejectedSave(route, status).result.status, 400);
        });
        test(`${name} explains recovery with fixed guidance`, () => {
            assert.match(rejectedSave(route, status).result.body.error!, guidance);
        });
        test(`${name} does not export API credentials`, () => {
            assert.equal(rejectedSave(route, status).result.body.snippet, undefined);
        });
        test(`${name} does not persist a partial connection`, () => {
            assert.deepEqual(rejectedSave(route, status).h.writes, []);
        });
        test(`${name} excludes raw secrets from diagnostics`, () => {
            const { h, result } = rejectedSave(route, status);
            assert.doesNotMatch(safe({ result, logs: h.logs }), /secret/);
        });
        test(`${name} succeeds after the provider recovers`, () => {
            const { h } = rejectedSave(route, status);
            h.reject("");
            assert.equal(h.request("save", { ...selection }).status, 200);
        });
    }
    function writeFailure() {
        const h = connected();
        h.failWrite();
        return { h, result: h.request("save", selection) };
    }
    test("reports verified persistence failure", () => {
        assert.equal(writeFailure().result.body.code, "save_failed");
    });
    test("does not export credentials when persistence fails", () => {
        assert.equal(writeFailure().result.body.snippet, undefined);
    });
    test("does not report a failed write as persisted", () => {
        assert.deepEqual(writeFailure().h.writes, []);
    });
    test("retains the PAT flow for retry after a write failure", () => {
        const { h } = writeFailure();
        assert.equal(h.request("resume").body.connected, true);
    });
});

describe("guidedSetup.execute save grants and inputs", () => {
    {
        function removed() {
            const allowed = ["master"];
            const h = connected({
                provider: (url) =>
                    url.pathname.endsWith("/api_keys/key")
                        ? {
                              accessToken: "delivery-secret",
                              preview_api_key: { sys: { id: "preview" } },
                              environments: allowed.map((id) => ({ sys: { id } })),
                          }
                        : undefined,
            });
            h.request("options", { spaceId: "space" });

            return { h, result: h.request("save", { ...selection, environment: "release" }) };
        }
        test(`rechecks the release grant before saving`, () => {
            assert.equal(removed().result.body.code, "delivery_not_enabled");
        });
        test(`does not retrieve the Preview key after the release grant check fails`, () => {
            assert.equal(
                removed().h.calls.some((call) => call.url.includes("/preview_api_keys/")),
                false,
            );
        });
        test(`does not persist the ungranted release`, () => {
            assert.deepEqual(removed().h.writes, []);
        });
        test(`does not export credentials for ungranted release`, () => {
            assert.equal(removed().result.body.snippet, undefined);
        });
    }
    {
        function removed() {
            const allowed = ["master"];
            const h = connected({
                provider: (url) =>
                    url.pathname.endsWith("/api_keys/key")
                        ? {
                              accessToken: "delivery-secret",
                              preview_api_key: { sys: { id: "preview" } },
                              environments: allowed.map((id) => ({ sys: { id } })),
                          }
                        : undefined,
            });
            h.request("options", { spaceId: "space" });

            return { h, result: h.request("save", { ...selection, environment: "blocked" }) };
        }
        test(`rechecks the blocked grant before saving`, () => {
            assert.equal(removed().result.body.code, "delivery_not_enabled");
        });
        test(`does not retrieve the Preview key after the blocked grant check fails`, () => {
            assert.equal(
                removed().h.calls.some((call) => call.url.includes("/preview_api_keys/")),
                false,
            );
        });
        test(`does not persist the ungranted blocked`, () => {
            assert.deepEqual(removed().h.writes, []);
        });
        test(`does not export credentials for ungranted blocked`, () => {
            assert.equal(removed().result.body.snippet, undefined);
        });
    }
    {
        function removed() {
            let allowed = ["master"];
            const h = connected({
                provider: (url) =>
                    url.pathname.endsWith("/api_keys/key")
                        ? {
                              accessToken: "delivery-secret",
                              preview_api_key: { sys: { id: "preview" } },
                              environments: allowed.map((id) => ({ sys: { id } })),
                          }
                        : undefined,
            });
            h.request("options", { spaceId: "space" });

            allowed = [];
            return { h, result: h.request("save", { ...selection, environment: "master" }) };
        }
        test(`rechecks the master grant before saving`, () => {
            assert.equal(removed().result.body.code, "delivery_not_enabled");
        });
        test(`does not retrieve the Preview key after the master grant check fails`, () => {
            assert.equal(
                removed().h.calls.some((call) => call.url.includes("/preview_api_keys/")),
                false,
            );
        });
        test(`does not persist the ungranted master`, () => {
            assert.deepEqual(removed().h.writes, []);
        });
        test(`does not export credentials for ungranted master`, () => {
            assert.equal(removed().result.body.snippet, undefined);
        });
    }
    test("allows a grant restored before retry", () => {
        let allowed: string[] = [];
        const h = connected({
            provider: (url) =>
                url.pathname.endsWith("/api_keys/key")
                    ? {
                          accessToken: "delivery-secret",
                          preview_api_key: { sys: { id: "preview" } },
                          environments: allowed.map((id) => ({ sys: { id } })),
                      }
                    : undefined,
        });
        h.request("save", selection);
        allowed = ["master"];
        assert.equal(h.request("save", selection).status, 200);
    });
    for (const action of ["options", "save"]) {
        test(`${action} rejects an absent selected space`, () => {
            const h = connected();
            assert.equal(h.request(action).status, 400);
        });
        test(`${action} missing selection makes no provider request`, () => {
            const h = connected();
            h.calls.length = 0;
            h.request(action);
            assert.deepEqual(h.calls, []);
        });
    }
    for (const missing of ["keyId", "environment"]) {
        test(`save rejects absent ${missing}`, () => {
            const h = connected();
            assert.equal(h.request("save", { ...selection, [missing]: "" }).status, 400);
        });
        test(`save absent ${missing} makes no provider request`, () => {
            const h = connected();
            h.calls.length = 0;
            h.request("save", { ...selection, [missing]: "" });
            assert.deepEqual(h.calls, []);
        });
    }
    {
        function invalidToken() {
            const h = connected({
                provider: (url) =>
                    url.pathname.endsWith("/api_keys/key")
                        ? {
                              accessToken: "",
                              preview_api_key: { sys: { id: "preview" } },
                              environments: [{ sys: { id: "master" } }],
                          }
                        : undefined,
            });
            return { h, result: h.request("save", selection) };
        }
        test(`rejects a provider's empty Delivery token`, () => {
            assert.equal(invalidToken().result.status, 400);
        });
        test(`does not export a provider's empty token for credential setup`, () => {
            assert.equal(invalidToken().result.body.credentials, undefined);
        });
        test(`does not persist a provider's empty token`, () => {
            assert.deepEqual(invalidToken().h.writes, []);
        });
    }
    {
        function invalidToken() {
            const h = connected({
                provider: (url) =>
                    url.pathname.endsWith("/api_keys/key")
                        ? {
                              accessToken: "token\rheader",
                              preview_api_key: { sys: { id: "preview" } },
                              environments: [{ sys: { id: "master" } }],
                          }
                        : undefined,
            });
            return { h, result: h.request("save", selection) };
        }
        test(`rejects a provider's CR Delivery token`, () => {
            assert.equal(invalidToken().result.status, 400);
        });
        test(`does not export a provider's CR token for credential setup`, () => {
            assert.equal(invalidToken().result.body.credentials, undefined);
        });
        test(`does not persist a provider's CR token`, () => {
            assert.deepEqual(invalidToken().h.writes, []);
        });
    }
    {
        function invalidToken() {
            const h = connected({
                provider: (url) =>
                    url.pathname.endsWith("/api_keys/key")
                        ? {
                              accessToken: "token\nheader",
                              preview_api_key: { sys: { id: "preview" } },
                              environments: [{ sys: { id: "master" } }],
                          }
                        : undefined,
            });
            return { h, result: h.request("save", selection) };
        }
        test(`rejects a provider's LF Delivery token`, () => {
            assert.equal(invalidToken().result.status, 400);
        });
        test(`does not export a provider's LF token for credential setup`, () => {
            assert.equal(invalidToken().result.body.credentials, undefined);
        });
        test(`does not persist a provider's LF token`, () => {
            assert.deepEqual(invalidToken().h.writes, []);
        });
    }
});

describe("guidedSetup.execute successful save", () => {
    test("returns success after persistence", () => {
        assert.equal(saved().result.status, 200);
    });
    test("always exports the associated Preview key", () => {
        assert.equal(saved().result.body.credentials![1].kind, "preview");
    });
    test("does not write Preview tokens into preferences", () => {
        assert.equal(Object.hasOwn(saved().h.writes[0].values, "contentfulPreviewToken"), false);
    });
    test("exports both API keys on every successful save", () => {
        assert.equal(
            saved().result.body.snippet,
            'CONTENTFUL_CDA_TOKEN="delivery-secret"\nCONTENTFUL_PREVIEW_TOKEN="preview-secret"',
        );
    });
    test("never exports the PAT", () => {
        assert.doesNotMatch(saved().result.body.snippet!, /pat-secret/);
    });
    test("never exports non-secret connection settings", () => {
        assert.doesNotMatch(saved().result.body.snippet!, /CONTENTFUL_ENVIRONMENT/);
    });
    test("persists only the governed connection preference set", () => {
        assert.deepEqual(
            Object.keys(saved().h.writes[0].values).sort(),
            ["contentfulSpaceId", "contentfulEnvironment", "contentfulHost", "contentfulPreviewHost"].sort(),
        );
    });
    test("persists to the selected merchant site", () => {
        assert.equal(saved().h.writes[0].site, "A");
    });
    test("preserves the selected alias ID instead of substituting its target", () => {
        assert.equal(saved().h.writes[0].values.contentfulEnvironment, "master");
    });
    test("exports the validated Preview token for native credential setup", () => {
        assert.equal(saved().result.body.credentials![1].token, "preview-secret");
    });
    test("drops the private PAT after a completed save", () => {
        assert.equal(saved().h.session.privacy.contentfulGuidedSetup, null);
    });
    test("prevents reuse of the completed PAT session", () => {
        const { h } = saved();
        assert.equal(h.request("save", selection).status, 400);
    });
});

describe("guidedSetup.execute opaque values", () => {
    const selected = {
        spaceId: "space.v2 value",
        keyId: "key.v2 value",
        environment: "env.v2 value",
    };
    const previewId = "preview.v2 value";
    const spacePath = `/spaces/${encodeURIComponent(selected.spaceId)}`;
    function opaque() {
        const h = connected({
            provider(url) {
                if (url.pathname === `${spacePath}/api_keys`) {
                    return {
                        items: [
                            {
                                sys: { id: selected.keyId },
                                environments: [{ sys: { id: selected.environment } }],
                            },
                        ],
                        total: 1,
                    };
                }
                if (url.pathname === `${spacePath}/environment_aliases`) {
                    return { items: [], total: 0 };
                }
                if (url.pathname === `${spacePath}/environments`) {
                    return { items: [{ sys: { id: selected.environment } }], total: 1 };
                }
                if (url.pathname === `${spacePath}/api_keys/${encodeURIComponent(selected.keyId)}`) {
                    return {
                        accessToken: "delivery-secret",
                        environments: [{ sys: { id: selected.environment } }],
                        preview_api_key: { sys: { id: previewId } },
                    };
                }
                if (url.pathname === `${spacePath}/preview_api_keys/${encodeURIComponent(previewId)}`) {
                    return { accessToken: "preview-secret" };
                }
            },
        });
        return h;
    }
    test("returns an opaque selected space ID unchanged", () => {
        const h = opaque();
        assert.equal(h.request("options", { spaceId: selected.spaceId }).body.keys![0].spaceId, selected.spaceId);
    });
    test("compares raw environment grants", () => {
        const h = opaque();
        assert.deepEqual(h.request("options", { spaceId: selected.spaceId }).body.keys![0].environments, [
            selected.environment,
        ]);
    });
    test("saves opaque IDs without local identifier grammars", () => {
        assert.equal(opaque().request("save", { ...selected }).status, 200);
    });
    test("persists the raw space ID", () => {
        const h = opaque();
        h.request("save", { ...selected });
        assert.equal(h.writes[0].values.contentfulSpaceId, selected.spaceId);
    });
    test("persists the raw environment ID", () => {
        const h = opaque();
        h.request("save", { ...selected });
        assert.equal(h.writes[0].values.contentfulEnvironment, selected.environment);
    });
    const pat = `pat-${"a".repeat(5000)}`;
    const delivery = `delivery "quoted" \\ ${"b".repeat(5000)}`;
    function large() {
        const h = harness({
            provider: (url) =>
                url.pathname.endsWith("/api_keys/key")
                    ? {
                          accessToken: delivery,
                          preview_api_key: { sys: { id: "preview" } },
                          environments: [{ sys: { id: "master" } }],
                      }
                    : undefined,
        });
        h.connect({ personalAccessToken: pat });
        return { h, result: h.request("save", selection) };
    }
    test("accepts large opaque credentials without truncation", () => {
        assert.equal(large().result.status, 200);
    });
    test("passes the large PAT unchanged to management", () => {
        assert.equal(large().h.calls[0].headers.Authorization, `Bearer ${pat}`);
    });
    test("exports the large Delivery key unchanged for native credential setup", () => {
        assert.equal(large().result.body.credentials![0].token, delivery);
    });
    test("JSON export encoding round-trips the original opaque Delivery key", () => {
        assert.equal(
            JSON.parse(large().result.body.snippet!.split("\n")[0].slice("CONTENTFUL_CDA_TOKEN=".length)),
            delivery,
        );
    });
});

describe("guidedSetup.execute registered service callbacks", () => {
    test("uses the governed management service ID", () => {
        assert.equal(connected().services[0].name, "contentful.management.api");
    });
    test("uses explicit request credentials rather than configured service authentication", () => {
        assert.deepEqual(connected().services[0].authentication, ["NONE"]);
    });
    test("uses read-only HTTP methods for discovery and probes", () => {
        assert.equal(
            saved().h.calls.every((call) => call.method === "GET"),
            true,
        );
    });
    for (const callback of ["getRequestLogMessage", "getResponseLogMessage", "filterLogMessage"] as const) {
        test(`${callback} suppresses communication payloads`, () => {
            const h = connected();
            assert.doesNotMatch(h.services[0].callbacks[callback]("Bearer secret-token response secret-key"), /secret/);
        });
    }
    test("rejects malformed provider JSON", () => {
        const h = connected();
        assert.throws(() => h.services[0].callbacks.parseResponse(null, { text: "invalid-json" }));
    });
});

describe("Configuration page and JSON pipeline contracts", () => {
    for (const { name, next } of [
        { name: "Data", next: '<branch basename="Save">' },
        { name: "Save", next: '<branch basename="GuidedSetup">' },
        { name: "GuidedSetup", next: "</pipeline>" },
    ]) {
        test(`${name} terminates JSON without rendering a native interaction`, () => {
            const pipeline = read("pipelines/ViewContentfulConfiguration.xml");
            assert.ok(pipeline.includes(`<branch basename="${name}">`));
            const branch = pipeline.slice(pipeline.indexOf(`<branch basename="${name}">`), pipeline.indexOf(next));
            assert.doesNotMatch(branch, /interaction-node|end-node/);
        });
        test(`${name} stops after its JSON action`, () => {
            const pipeline = read("pipelines/ViewContentfulConfiguration.xml");
            assert.ok(pipeline.includes(`<branch basename="${name}">`));
            const branch = pipeline.slice(pipeline.indexOf(`<branch basename="${name}">`), pipeline.indexOf(next));
            assert.match(branch, /stop-node/);
        });
    }
    test("the Configuration element encodes initialization JSON for its quoted attribute", () => {
        assert.match(
            read("templates/default/contentful/Configuration.isml"),
            /data-initial-model="<isprint value="\$\{JSON\.stringify\(pdict\.ContentfulManagement\)\}" encoding="htmldoublequote"\s*\/>"/,
        );
    });
    test("the Data branch invokes its authorized view action", () => {
        assert.match(read("pipelines/ViewContentfulConfiguration.xml"), /contentful\/ConfigurationData\.js/);
    });
});

for (const name of ["Data", "Save"]) {
    test(`Configuration ${name} declares the native view binding`, () => {
        const pipeline = read("pipelines/ViewContentfulConfiguration.xml");
        const start = pipeline.indexOf(`<branch basename="${name}">`);
        assert.ok(start >= 0);
        const branch = pipeline.slice(start, pipeline.indexOf("</branch>", start));
        assert.match(branch, /key-binding alias="ContentfulManagement" key="ContentfulManagement"/);
    });
}
test("Configuration registers its native sub-pipelines under the module grant", () => {
    assert.match(
        read("bm_extensions.xml"),
        /id="contentful-configuration"[\s\S]*?<pipeline name="ViewContentfulConfiguration"/,
    );
});

test("Cancel performs no preference writes", () => {
    const h = connected();
    h.request("cancel");
    assert.deepEqual(h.writes, []);
});
test("Cancel leaves a previously saved connection unchanged", () => {
    const { h } = saved();
    const previous = safe(h.writes);
    h.request("cancel");
    assert.equal(safe(h.writes), previous);
});

test("saving reads keys through Management without Delivery or Preview API requests", () => {
    const { h } = saved();
    assert.equal(
        h.calls.every((call) => new URL(call.url).hostname === "api.contentful.com"),
        true,
    );
});
for (const row of [
    { name: "Delivery", host: "cdn.contentful.com" },
    { name: "Preview", host: "preview.contentful.com" },
]) {
    test(`${row.name} connectivity failures do not block saving retrieved keys`, () => {
        const h = connected();
        h.reject(row.host, 503);
        assert.equal(h.request("save", selection).status, 200);
    });
}
