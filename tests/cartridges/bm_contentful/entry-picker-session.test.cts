import { test } from "node:test";
import assert = require("node:assert/strict");
import { entry, result, summary, page, server, browser, response, settle } from "./helpers/entry-picker.fixture.cjs";

test("entry browser: explains a native permission denial", async (t) => {
    const denied = true;
    const ui = browser(
        ({ parameters }) => {
            if (parameters.entryId) {
                return response(page([summary("saved")]));
            }
            return denied ? response({}, 403) : response(page([summary("found")]));
        },
        { prepared: true },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("denied");
    ui.flushTimers();
    await settle();
    assert.match(ui.status(), /permissions/);
});

test("entry browser: preserves validity after permission denial", async (t) => {
    const denied = true;
    const ui = browser(
        ({ parameters }) => {
            if (parameters.entryId) {
                return response(page([summary("saved")]));
            }
            return denied ? response({}, 403) : response(page([summary("found")]));
        },
        { prepared: true },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("denied");
    ui.flushTimers();
    await settle();

    assert.equal(ui.input!.getAttribute("aria-invalid"), "false");
});

test("entry browser: retries a previously denied search", async (t) => {
    let denied = true;
    const ui = browser(
        ({ parameters }) => {
            if (parameters.entryId) {
                return response(page([summary("saved")]));
            }
            return denied ? response({}, 403) : response(page([summary("found")]));
        },
        { prepared: true },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("denied");
    ui.flushTimers();
    await settle();

    denied = false;
    await ui.type("retry");
    ui.flushTimers();
    await settle();
    assert.equal(ui.options().at(-1)!.textContent, "found");
});

test("entry browser: clears the prior failure message after successful retry", async (t) => {
    let denied = true;
    const ui = browser(
        ({ parameters }) => {
            if (parameters.entryId) {
                return response(page([summary("saved")]));
            }
            return denied ? response({}, 403) : response(page([summary("found")]));
        },
        { prepared: true },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("denied");
    ui.flushTimers();
    await settle();

    denied = false;
    await ui.type("retry");
    ui.flushTimers();
    await settle();

    assert.equal(ui.status().includes("Search unavailable"), false);
});

test("entry browser: does not change selection after permission retry", async (t) => {
    let denied = true;
    const ui = browser(
        ({ parameters }) => {
            if (parameters.entryId) {
                return response(page([summary("saved")]));
            }
            return denied ? response({}, 403) : response(page([summary("found")]));
        },
        { prepared: true },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("denied");
    ui.flushTimers();
    await settle();

    denied = false;
    await ui.type("retry");
    ui.flushTimers();
    await settle();

    assert.equal(ui.changes().length, 0);
});
test("session contract: rejects a token from another session with HTTP 403", async () => {
    const app = server(() => result([entry("selected")]));
    const wrong = app.request({
        csrf_token: "rest-session-csrf",
        entryId: "selected",
    });
    assert.equal(wrong.status, 403);
});

test("session contract: rejects a token from another session before executing the Script adapter", async () => {
    const app = server(() => result([entry("selected")]));
    const wrong = app.request({
        csrf_token: "rest-session-csrf",
        entryId: "selected",
    });

    assert.equal(wrong.adapterExecuted, false);
});

test("session contract: rejects a token from another session before Contentful access", async () => {
    const app = server(() => result([entry("selected")]));
    app.request({
        csrf_token: "rest-session-csrf",
        entryId: "selected",
    });

    assert.equal(app.calls.length, 0);
});

/** Stage browser hydration with a stale REST token; observations stay outside callback control flow. */
async function liveSessionLookup() {
    const app = server(() => result([entry("selected")]));
    const observations: { token: string; adapterExecuted: boolean; expires: number | null | undefined }[] = [];
    const ui = browser(({ parameters, options }) => {
        const output = app.request(parameters, options.method);
        observations.push({
            token: parameters.csrf_token,
            adapterExecuted: output.adapterExecuted,
            expires: output.expires,
        });
        return response(output.data, output.status, output.headers["content-type"]);
    });
    await ui.ready(
        { entryId: "selected" },
        {
            config: { ...app.config, csrf: { name: "csrf_token", token: "rest-session-csrf" } },
        },
    );
    return { ui, observations };
}

test("session contract: bootstraps one lookup despite a stale REST token in editor config", async (t) => {
    const { ui } = await liveSessionLookup();
    t.after(ui.close);
    await settle();
    assert.equal(ui.requests.length, 1);
});

test("session contract: preserves selected-entry validity after live browser-token bootstrap", async (t) => {
    const { ui } = await liveSessionLookup();
    t.after(ui.close);
    await settle();
    assert.equal(ui.input!.getAttribute("aria-invalid"), "false");
});

test("session contract: does not emit a value during live browser-token hydration", async (t) => {
    const { ui } = await liveSessionLookup();
    t.after(ui.close);
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("session contract: substitutes the live browser token for a stale REST configuration token", async (t) => {
    const { ui, observations } = await liveSessionLookup();
    t.after(ui.close);
    await settle();
    assert.deepEqual(
        observations.map((observation) => observation.token),
        ["bm-session-csrf"],
    );
});

test("session contract: executes the adapter after live browser-token bootstrap", async (t) => {
    const { ui, observations } = await liveSessionLookup();
    t.after(ui.close);
    await settle();
    assert.deepEqual(
        observations.map((observation) => observation.adapterExecuted),
        [true],
    );
});

test("session contract: disables endpoint caching after live browser-token bootstrap", async (t) => {
    const { ui, observations } = await liveSessionLookup();
    t.after(ui.close);
    await settle();
    assert.deepEqual(
        observations.map((observation) => observation.expires),
        [0],
    );
});
for (const referrer of [
    "",
    "https://bm.example/editor",
    "https://attacker.example/editor?csrf_token=foreign-token",
    "https://bm.example/editor?csrf_token=stale-token",
]) {
    test(`session contract: ignores referrer tokens when obtaining the live browser token (${String(referrer)})`, async (t) => {
        const ui = browser(
            () => {
                return response(page([summary("saved")]));
            },
            { referrer },
        );
        t.after(ui.close);
        await ui.ready({ entryId: "saved" });
        await settle();
        assert.deepEqual(
            ui.requests.map((request) => request.parameters.csrf_token),
            ["bm-session-csrf"],
        );
    });

    test(`session contract: keeps editing enabled independently of referrer tokens (${String(referrer)})`, async (t) => {
        const ui = browser(
            () => {
                return response(page([summary("saved")]));
            },
            { referrer },
        );
        t.after(ui.close);
        await ui.ready({ entryId: "saved" });
        await settle();

        assert.equal((ui.input! as HTMLInputElement).disabled, false);
    });

    test(`session contract: never serializes referrer tokens as selected values (${String(referrer)})`, async (t) => {
        const ui = browser(
            () => {
                return response(page([summary("saved")]));
            },
            { referrer },
        );
        t.after(ui.close);
        await ui.ready({ entryId: "saved" });
        await settle();

        assert.equal(ui.changes().length, 0);
    });
}
for (const [condition, sessionFetcher] of [
    ["denied", () => response({}, 403)],
    [
        "redirected",
        () => {
            throw new Error("redirect blocked");
        },
    ],
] as const) {
    test(`session contract: sends no lookup after Session bootstrap failure (${condition})`, async (t) => {
        const ui = browser(
            () => {
                throw new Error("No search expected");
            },
            { sessionFetcher },
        );
        t.after(ui.close);
        await ui.ready({ entryId: "saved" });
        await settle();
        assert.equal(ui.requests.length, 0);
    });

    test(`session contract: allows retry after Session bootstrap failure (${condition})`, async (t) => {
        const ui = browser(
            () => {
                throw new Error("No search expected");
            },
            { sessionFetcher },
        );
        t.after(ui.close);
        await ui.ready({ entryId: "saved" });
        await settle();

        assert.equal((ui.input! as HTMLInputElement).disabled, false);
    });

    test(`session contract: explains that bootstrap failure preserved selection (${condition})`, async (t) => {
        const ui = browser(
            () => {
                throw new Error("No search expected");
            },
            { sessionFetcher },
        );
        t.after(ui.close);
        await ui.ready({ entryId: "saved" });
        await settle();

        assert.match(ui.status(), /selection has been preserved/);
    });

    test(`session contract: does not clear selection after bootstrap failure (${condition})`, async (t) => {
        const ui = browser(
            () => {
                throw new Error("No search expected");
            },
            { sessionFetcher },
        );
        t.after(ui.close);
        await ui.ready({ entryId: "saved" });
        await settle();

        assert.equal(ui.changes().length, 0);
    });
}
for (const searchUrl of [
    "https://attacker.example/ContentfulPicker-Search",
    "http://bm.example/ContentfulPicker-Search",
]) {
    test(`session contract: sends no credentials to an unsafe lookup endpoint (${String(searchUrl)})`, async (t) => {
        const ui = browser(() => {
            throw new Error("No request expected");
        });
        t.after(ui.close);
        await ui.ready(
            { entryId: "saved" },
            {
                config: {
                    searchUrl,
                    sessionUrl: "https://bm.example/ContentfulPicker-Session",
                    csrf: { name: "csrf_token" },
                },
            },
        );
        await settle();
        assert.equal(ui.requests.length, 0);
    });

    test(`session contract: disables editing for an unsafe lookup endpoint (${String(searchUrl)})`, async (t) => {
        const ui = browser(() => {
            throw new Error("No request expected");
        });
        t.after(ui.close);
        await ui.ready(
            { entryId: "saved" },
            {
                config: {
                    searchUrl,
                    sessionUrl: "https://bm.example/ContentfulPicker-Session",
                    csrf: { name: "csrf_token" },
                },
            },
        );
        await settle();

        assert.equal((ui.input! as HTMLInputElement).disabled, true);
    });
}
test("session contract: sends no lookup from a foreign iframe origin", async (t) => {
    const ui = browser(
        () => {
            throw new Error("No request expected");
        },
        { documentUrl: "https://attacker.example/editor" },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    assert.equal(ui.requests.length, 0);
});

test("session contract: disables editing in a foreign iframe origin", async (t) => {
    const ui = browser(
        () => {
            throw new Error("No request expected");
        },
        { documentUrl: "https://attacker.example/editor" },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.equal((ui.input! as HTMLInputElement).disabled, true);
});
/** Stage a lookup whose endpoint/referrer contain obsolete tokens, recording native transport requests. */
async function staleQueryTokenLookup() {
    const token = "BM+session/token=padding";
    const ui = browser(() => response(page([summary("saved")])), {
        referrer: "https://bm.example/editor?csrf_token=stale",
        hostToken: token,
    });
    await ui.ready(
        { entryId: "saved" },
        {
            config: {
                searchUrl: "https://bm.example/ContentfulPicker-Search?csrf_token=rest-session-token",
                sessionUrl: "https://bm.example/ContentfulPicker-Session",
                csrf: { name: "csrf_token" },
            },
        },
    );
    return { ui, token };
}

test("session contract: removes stale endpoint query tokens before lookup", async (t) => {
    const { ui } = await staleQueryTokenLookup();
    t.after(ui.close);
    await settle();
    assert.deepEqual(
        ui.requests.map((request) => new URL(request.url).searchParams.getAll("csrf_token")),
        [[]],
    );
});

test("session contract: uses the live browser token in the lookup form body", async (t) => {
    const { ui, token } = await staleQueryTokenLookup();
    t.after(ui.close);
    await settle();
    assert.deepEqual(
        ui.requests.map((request) => new URLSearchParams(request.options.body).get("csrf_token")),
        [token],
    );
});

test("session contract: serializes exactly one CSRF token in each lookup form body", async (t) => {
    const { ui } = await staleQueryTokenLookup();
    t.after(ui.close);
    await settle();
    assert.deepEqual(
        ui.requests.map((request) => new URLSearchParams(request.options.body).getAll("csrf_token").length),
        [1],
    );
});

test("session contract: keeps a hydrated entry valid after replacing stale query tokens", async (t) => {
    const { ui } = await staleQueryTokenLookup();
    t.after(ui.close);
    await settle();
    assert.equal(ui.input!.getAttribute("aria-invalid"), "false");
});

test("session contract: omits browser tokens from rendered DOM", async (t) => {
    const { ui, token } = await staleQueryTokenLookup();
    t.after(ui.close);
    await settle();
    assert.equal(ui.window.document.body.textContent.includes(token), false);
});

test("session contract: omits browser tokens from emitted editor events", async (t) => {
    const { ui, token } = await staleQueryTokenLookup();
    t.after(ui.close);
    await settle();
    assert.equal(JSON.stringify(ui.events).includes(token), false);
});
test("session contract: obtains a fresh browser token after BM session refresh", async (t) => {
    const tokens: string[] = [];
    const ui = browser(
        ({ parameters }) => {
            tokens.push(parameters.csrf_token);
            return response(page([summary("saved")]));
        },
        { referrer: "https://bm.example/editor?csrf_token=expired-session-token" },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    ui.setHostToken("refreshed-bm-session-csrf");
    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    assert.deepEqual(tokens, ["bm-session-csrf", "refreshed-bm-session-csrf"]);
});

test("session contract: sends a CSRF token in every lookup body", async (t) => {
    const tokens: string[] = [];
    const ui = browser(
        ({ parameters }) => {
            tokens.push(parameters.csrf_token);
            return response(page([summary("saved")]));
        },
        { referrer: "https://bm.example/editor?csrf_token=expired-session-token" },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    ui.setHostToken("refreshed-bm-session-csrf");
    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();

    assert.ok(ui.requests.every((request) => new URLSearchParams(request.options.body).has("csrf_token")));
});

test("session contract: omits refreshed tokens from diagnostics", async (t) => {
    const tokens: string[] = [];
    const ui = browser(
        ({ parameters }) => {
            tokens.push(parameters.csrf_token);
            return response(page([summary("saved")]));
        },
        { referrer: "https://bm.example/editor?csrf_token=expired-session-token" },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    ui.setHostToken("refreshed-bm-session-csrf");
    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();

    assert.equal(JSON.stringify(ui.logs).includes("refreshed-bm-session-csrf"), false);
});

test("session contract: does not commit values during token renewal", async (t) => {
    const tokens: string[] = [];
    const ui = browser(
        ({ parameters }) => {
            tokens.push(parameters.csrf_token);
            return response(page([summary("saved")]));
        },
        { referrer: "https://bm.example/editor?csrf_token=expired-session-token" },
    );
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    ui.setHostToken("refreshed-bm-session-csrf");
    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();

    assert.equal(ui.changes().length, 0);
});

test(`session contract: keeps editing enabled after native-style HTTP failure (${JSON.stringify([403, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 403, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    assert.equal((ui.input! as HTMLInputElement).disabled, false);
});

test(`session contract: preserves selection validity after native-style HTTP failure (${JSON.stringify([403, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 403, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.equal(ui.input!.getAttribute("aria-invalid"), "false");
});

test(`session contract: does not clear values after native-style HTTP failure (${JSON.stringify([403, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 403, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.equal(ui.changes().length, 0);
});

test(`session contract: localizes denial and server failures separately (${JSON.stringify([403, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 403, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.match(ui.status(), /Business Manager denied/);
});

test(`session contract: does not log failed responses (${JSON.stringify([403, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 403, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.deepEqual(ui.logs, []);
});

test(`session contract: omits browser-session tokens from response diagnostics (${JSON.stringify([403, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 403, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    const output = JSON.stringify(ui.logs);
    assert.equal(output.includes("bm-session-csrf"), false);
});

test(`session contract: omits raw server responses from diagnostics (${JSON.stringify([403, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 403, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    const output = JSON.stringify(ui.logs);

    assert.equal(output.includes("private server error"), false);
});

test(`session contract: omits request URLs from response diagnostics (${JSON.stringify([403, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 403, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    const output = JSON.stringify(ui.logs);

    assert.equal(output.includes("https://"), false);
});

test(`session contract: keeps editing enabled after native-style HTTP failure (${JSON.stringify([500, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 500, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    assert.equal((ui.input! as HTMLInputElement).disabled, false);
});

test(`session contract: preserves selection validity after native-style HTTP failure (${JSON.stringify([500, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 500, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.equal(ui.input!.getAttribute("aria-invalid"), "false");
});

test(`session contract: does not clear values after native-style HTTP failure (${JSON.stringify([500, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 500, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.equal(ui.changes().length, 0);
});

test(`session contract: localizes denial and server failures separately (${JSON.stringify([500, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 500, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.match(ui.status(), /saved entry could not be checked/);
});

test(`session contract: does not log failed responses (${JSON.stringify([500, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 500, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.deepEqual(ui.logs, []);
});

test(`session contract: omits browser-session tokens from response diagnostics (${JSON.stringify([500, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 500, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    const output = JSON.stringify(ui.logs);
    assert.equal(output.includes("bm-session-csrf"), false);
});

test(`session contract: omits raw server responses from diagnostics (${JSON.stringify([500, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 500, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    const output = JSON.stringify(ui.logs);

    assert.equal(output.includes("private server error"), false);
});

test(`session contract: omits request URLs from response diagnostics (${JSON.stringify([500, "text/html"])})`, async (t) => {
    const ui = browser(() => response("private server error", 500, "text/html"));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    const output = JSON.stringify(ui.logs);

    assert.equal(output.includes("https://"), false);
});
test("session contract: explains explicit CSRF failure during saved-entry hydration", async (t) => {
    const ui = browser(() => response({ code: "csrf_invalid", error: "private token must not be displayed" }, 403));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    assert.match(ui.status(), /could not verify.*session/);
});

test("session contract: does not mislabel explicit CSRF failure as missing permissions", async (t) => {
    const ui = browser(() => response({ code: "csrf_invalid", error: "private token must not be displayed" }, 403));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.equal(ui.status().includes("permissions"), false);
});

test("session contract: explains explicit CSRF failure during text search", async (t) => {
    const ui = browser(() => response({ code: "csrf_invalid", error: "private token must not be displayed" }, 403));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    assert.match(ui.status(), /could not verify the search session/);
});

test("session contract: omits private CSRF error details from diagnostics", async (t) => {
    const ui = browser(() => response({ code: "csrf_invalid", error: "private token must not be displayed" }, 403));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();

    assert.equal(JSON.stringify(ui.logs).includes("private token"), false);
});

test("session contract: does not clear selection on explicit CSRF failure", async (t) => {
    const ui = browser(() => response({ code: "csrf_invalid", error: "private token must not be displayed" }, 403));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();

    assert.equal(ui.changes().length, 0);
});
test("session contract: preserves selected-entry validity after a login redirect", async (t) => {
    const ui = browser(() => ({
        ...response({}, 200, "text/html"),
        url: "https://login.example/login",
    }));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    assert.equal(ui.input!.getAttribute("aria-invalid"), "false");
});

test("session contract: explains failed saved-entry verification after a login redirect", async (t) => {
    const ui = browser(() => ({
        ...response({}, 200, "text/html"),
        url: "https://login.example/login",
    }));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.match(ui.status(), /saved entry could not be checked/);
});

test("session contract: does not commit a login redirect response", async (t) => {
    const ui = browser(() => ({
        ...response({}, 200, "text/html"),
        url: "https://login.example/login",
    }));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();

    assert.equal(ui.changes().length, 0);
});
