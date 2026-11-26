import { test, type TestContext } from "node:test";
import assert = require("node:assert/strict");
import { browser, asset, videoAsset, page, settle, type BrowserOptions } from "./helpers/media-browser.fixture.cjs";
/** These cases deliberately retain the actual resource-order and session/XHR transport wiring. */
async function native(t: TestContext, options: BrowserOptions = {}) {
    const app = browser({ ...options, nativeTransport: true });
    t.after(() => app.close());
    await settle();
    return app;
}
{
    const summary = asset;
    test(`image native transport hydrates using the configured endpoint`, async (t) => {
        const app = await native(t, {
            mediaType: "image",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        assert.deepEqual(
            app.xhrCalls.map(({ method, url }) => ({ method, url })),
            [
                {
                    method: "POST",
                    url: `https://bm.example/Assets`,
                },
            ],
        );
    });
    test(`image native transport posts the browser-session CSRF token`, async (t) => {
        const app = await native(t, {
            mediaType: "image",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        assert.equal(app.xhrCalls[0].body?.get("csrf"), "browser-token");
    });
    test(`image native resources render the saved source`, async (t) => {
        const app = await native(t, {
            mediaType: "image",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        assert.equal(Boolean(app.document.querySelector("img")), true);
    });
}
{
    const summary = videoAsset;
    test(`video native transport hydrates using the configured endpoint`, async (t) => {
        const app = await native(t, {
            mediaType: "video",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        assert.deepEqual(
            app.xhrCalls.map(({ method, url }) => ({ method, url })),
            [
                {
                    method: "POST",
                    url: `https://bm.example/Videos`,
                },
            ],
        );
    });
    test(`video native transport posts the browser-session CSRF token`, async (t) => {
        const app = await native(t, {
            mediaType: "video",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        assert.equal(app.xhrCalls[0].body?.get("csrf"), "browser-token");
    });
    test(`video native resources render the saved source`, async (t) => {
        const app = await native(t, {
            mediaType: "video",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        assert.equal(Boolean(app.document.querySelector("video source")), true);
    });
}
for (const [name, read, expected] of [
    ["session URL", (call: { url: string; options: RequestInit }) => call.url, "https://bm.example/Session"],
    ["same-origin cookies", (call: { url: string; options: RequestInit }) => call.options.credentials, "same-origin"],
    ["uncached session", (call: { url: string; options: RequestInit }) => call.options.cache, "no-store"],
    ["rejected redirects", (call: { url: string; options: RequestInit }) => call.options.redirect, "error"],
    [
        "XHR barrier",
        (call: { url: string; options: RequestInit }) => new Headers(call.options.headers).get("X-Requested-With"),
        "XMLHttpRequest",
    ],
] as const) {
    test(`media native Session requests use ${name}`, async (t) => {
        const app = await native(t, {
            value: { assetId: "saved" },
            respond: () => page([asset("saved")]),
        });
        assert.equal(read(app.sessionCalls[0]), expected);
    });
}

test(`native Session failure preserves saved selection: validity`, async (t) => {
    const app = await native(t, {
        value: { assetId: "saved" },
        sessionError: true,
    });

    assert.equal(app.events.at(-1)?.payload, true);
});

test(`native Session failure preserves saved selection: guidance`, async (t) => {
    const app = await native(t, {
        value: { assetId: "saved" },
        sessionError: true,
    });

    assert.match(app.document.getElementById("contentful-asset-status")!.textContent!, /preserved/);
});

test(`native Session failure preserves saved selection: choose`, async (t) => {
    const app = await native(t, {
        value: { assetId: "saved" },
        sessionError: true,
    });

    assert.equal((app.document.getElementById("contentful-asset-choose") as HTMLButtonElement).disabled, false);
});

test(`native Session failure preserves saved selection: no POST`, async (t) => {
    const app = await native(t, {
        value: { assetId: "saved" },
        sessionError: true,
    });

    assert.equal(app.requests.length, 0);
});

test(`native Session failure preserves saved selection: privacy`, async (t) => {
    const app = await native(t, {
        value: { assetId: "saved" },
        sessionError: true,
    });

    assert.deepEqual(app.diagnostics, []);
});

test(`native foreign redirect cannot replace saved selection: preview`, async (t) => {
    const app = await native(t, {
        value: { assetId: "saved" },
        respond: () => ({
            body: page([asset("bad")]),
            responseURL: "https://attacker.example/Assets",
        }),
    });

    assert.equal(app.document.querySelector("img"), null);
});

test(`native foreign redirect cannot replace saved selection: value`, async (t) => {
    const app = await native(t, {
        value: { assetId: "saved" },
        respond: () => ({
            body: page([asset("bad")]),
            responseURL: "https://attacker.example/Assets",
        }),
    });

    assert.equal(
        app.events.some((event) => event.type === "sfcc:value"),
        false,
    );
});

test(`native foreign redirect cannot replace saved selection: validity`, async (t) => {
    const app = await native(t, {
        value: { assetId: "saved" },
        respond: () => ({
            body: page([asset("bad")]),
            responseURL: "https://attacker.example/Assets",
        }),
    });

    assert.equal(app.events.at(-1)?.payload, true);
});
test("srcdoc fixture matches native inherited-origin URL semantics", async (t) => {
    const app = await native(t);
    assert.deepEqual(
        {
            href: app.window.location.href,
            documentOrigin: app.window.location.origin,
            inheritedOrigin: app.window.origin,
        },
        {
            href: "about:srcdoc",
            documentOrigin: "null",
            inheritedOrigin: "https://bm.example",
        },
    );
});

test("native browser transport works without parent-window access", async (t) => {
    const app = await native(t, { value: { assetId: "saved" }, respond: () => page([asset("saved")]) });
    assert.equal(app.window.parent, undefined);
});
