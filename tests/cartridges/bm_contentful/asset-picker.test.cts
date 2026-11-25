import { test, type TestContext } from "node:test";
import assert = require("node:assert/strict");
import {
    browser,
    asset,
    videoAsset,
    page,
    settle,
    deferred,
    localization,
    type BrowserOptions,
} from "./helpers/media-browser.fixture.cjs";

async function mount(t: TestContext, options: BrowserOptions = {}) {
    const app = browser(options);
    t.after(() => app.close());
    await settle();
    return app;
}
type App = ReturnType<typeof browser>;
const element = (app: App, name: string) => app.document.getElementById(`contentful-asset-${name}`)!;
const values = (app: App) => app.events.filter((event) => event.type === "sfcc:value");
const valid = (app: App) => app.events.filter((event) => event.type === "sfcc:valid").at(-1)?.payload;
const cards = (app: App) => [...app.document.querySelectorAll<HTMLButtonElement>(".contentful-asset-card")];
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

{
    const summary = asset;
    test(`image choose emits the native modal configuration`, async (t) => {
        const app = await mount(t, { mediaType: "image" });
        element(app, "choose").click();
        await app.update();
        assert.deepEqual(plain(app.events.find((event) => event.type === "sfcc:breakout")?.payload), {
            id: "assetDialog",
            type: "modal",
            title: `Choose a Contentful Image`,
        });
    });
    test(`image native Cancel preserves the saved value`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            value: { assetId: "old" },
            respond: () => page([summary("old")]),
        });
        element(app, "choose").click();
        await app.update();
        app.callbacks[0]({ type: "sfcc:breakoutCancel" });
        await app.update();
        assert.equal(values(app).length, 0);
    });
    test(`image native Apply persists only assetId`, async (t) => {
        const app = await mount(t, { mediaType: "image" });
        element(app, "choose").click();
        await app.update();
        app.callbacks[0]({
            type: "sfcc:breakoutApply",
            value: { assetId: "new", token: "not-persisted", url: "not-saved" },
        });
        await app.update();
        assert.deepEqual(plain(values(app).at(-1)?.payload), { assetId: "new" });
    });
    test(`image native Apply hydrates the committed preview`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            respond: (params) => page([summary(params.get("assetId"))]),
        });
        element(app, "choose").click();
        await app.update();
        app.callbacks[0]({ type: "sfcc:breakoutApply", value: { assetId: "new" } });
        await app.update();
        await settle();
        assert.match(element(app, "preview").textContent!, /new/);
    });
    test(`image explicit clear publishes null`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            value: { assetId: "old" },
            respond: () => page([summary("old")]),
        });
        element(app, "clear").click();
        await app.update();
        assert.equal(values(app).at(-1)?.payload, null);
    });
    {
        const options = {
            mediaType: "image",
            value: { assetId: "saved" },
            respond: () => page([]),
        };
        test(`image missing hydration invalidates`, async (t) => {
            const app = await mount(t, options);
            assert.equal(valid(app), false);
        });
        test(`image missing hydration preserves the stored ID`, async (t) => {
            const app = await mount(t, options);
            assert.equal(values(app).length, 0);
        });
        test(`image missing hydration shows specific recovery guidance`, async (t) => {
            const app = await mount(t, options);
            const guidance = {
                image: { missing: /unavailable or unpublished/, transient: /preserved/ },
                video: { missing: /saved video is unavailable/, transient: /saved video.*preserved/ },
            };
            assert.match(element(app, "status").textContent!, guidance["image" as "image" | "video"]["missing"]);
        });
        test(`image missing hydration does not fabricate a preview`, async (t) => {
            const app = await mount(t, options);
            assert.equal(app.document.querySelector("img, video"), null);
        });
    }
    {
        const options = {
            mediaType: "image",
            value: { assetId: "saved" },
            respond: () => ({ status: 503, body: {} }),
        };
        test(`image transient hydration preserves validity`, async (t) => {
            const app = await mount(t, options);
            assert.equal(valid(app), true);
        });
        test(`image transient hydration preserves the stored ID`, async (t) => {
            const app = await mount(t, options);
            assert.equal(values(app).length, 0);
        });
        test(`image transient hydration shows specific recovery guidance`, async (t) => {
            const app = await mount(t, options);
            const guidance = {
                image: { missing: /unavailable or unpublished/, transient: /preserved/ },
                video: { missing: /saved video is unavailable/, transient: /saved video.*preserved/ },
            };
            assert.match(element(app, "status").textContent!, guidance["image" as "image" | "video"]["transient"]);
        });
        test(`image transient hydration does not fabricate a preview`, async (t) => {
            const app = await mount(t, options);
            assert.equal(app.document.querySelector("img, video"), null);
        });
    }
    test(`image saved hydration requests its exact ID independently of search`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        assert.deepEqual([...app.requests[0]], [["assetId", "saved"]]);
    });
    test(`image disabled host blocks the native dialog`, async (t) => {
        const app = await mount(t, { mediaType: "image" });
        app.listeners["sfcc:disabled"](true);
        await app.update();
        element(app, "choose").dispatchEvent(new app.window.MouseEvent("click"));
        await app.update();
        assert.equal(app.callbacks.length, 0);
    });
    test(`image disabled host blocks clearing`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        app.listeners["sfcc:disabled"](true);
        await app.update();
        element(app, "clear").dispatchEvent(new app.window.MouseEvent("click"));
        await app.update();
        assert.equal(values(app).length, 0);
    });
    test(`image dialog card stages only assetId`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            dialog: true,
            respond: () => page([summary("one")]),
        });
        cards(app)[0].click();
        await app.update();
        assert.deepEqual(plain(values(app).at(-1)?.payload), { assetId: "one" });
    });
}
{
    const summary = videoAsset;
    test(`video choose emits the native modal configuration`, async (t) => {
        const app = await mount(t, { mediaType: "video" });
        element(app, "choose").click();
        await app.update();
        assert.deepEqual(plain(app.events.find((event) => event.type === "sfcc:breakout")?.payload), {
            id: "assetDialog",
            type: "modal",
            title: `Choose a Contentful Video`,
        });
    });
    test(`video native Cancel preserves the saved value`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            value: { assetId: "old" },
            respond: () => page([summary("old")]),
        });
        element(app, "choose").click();
        await app.update();
        app.callbacks[0]({ type: "sfcc:breakoutCancel" });
        await app.update();
        assert.equal(values(app).length, 0);
    });
    test(`video native Apply persists only assetId`, async (t) => {
        const app = await mount(t, { mediaType: "video" });
        element(app, "choose").click();
        await app.update();
        app.callbacks[0]({
            type: "sfcc:breakoutApply",
            value: { assetId: "new", token: "not-persisted", url: "not-saved" },
        });
        await app.update();
        assert.deepEqual(plain(values(app).at(-1)?.payload), { assetId: "new" });
    });
    test(`video native Apply hydrates the committed preview`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            respond: (params) => page([summary(params.get("assetId"))]),
        });
        element(app, "choose").click();
        await app.update();
        app.callbacks[0]({ type: "sfcc:breakoutApply", value: { assetId: "new" } });
        await app.update();
        await settle();
        assert.match(element(app, "preview").textContent!, /new/);
    });
    test(`video explicit clear publishes null`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            value: { assetId: "old" },
            respond: () => page([summary("old")]),
        });
        element(app, "clear").click();
        await app.update();
        assert.equal(values(app).at(-1)?.payload, null);
    });
    {
        const options = {
            mediaType: "video",
            value: { assetId: "saved" },
            respond: () => page([]),
        };
        test(`video missing hydration invalidates`, async (t) => {
            const app = await mount(t, options);
            assert.equal(valid(app), false);
        });
        test(`video missing hydration preserves the stored ID`, async (t) => {
            const app = await mount(t, options);
            assert.equal(values(app).length, 0);
        });
        test(`video missing hydration shows specific recovery guidance`, async (t) => {
            const app = await mount(t, options);
            const guidance = {
                image: { missing: /unavailable or unpublished/, transient: /preserved/ },
                video: { missing: /saved video is unavailable/, transient: /saved video.*preserved/ },
            };
            assert.match(element(app, "status").textContent!, guidance["video" as "image" | "video"]["missing"]);
        });
        test(`video missing hydration does not fabricate a preview`, async (t) => {
            const app = await mount(t, options);
            assert.equal(app.document.querySelector("img, video"), null);
        });
    }
    {
        const options = {
            mediaType: "video",
            value: { assetId: "saved" },
            respond: () => ({ status: 503, body: {} }),
        };
        test(`video transient hydration preserves validity`, async (t) => {
            const app = await mount(t, options);
            assert.equal(valid(app), true);
        });
        test(`video transient hydration preserves the stored ID`, async (t) => {
            const app = await mount(t, options);
            assert.equal(values(app).length, 0);
        });
        test(`video transient hydration shows specific recovery guidance`, async (t) => {
            const app = await mount(t, options);
            const guidance = {
                image: { missing: /unavailable or unpublished/, transient: /preserved/ },
                video: { missing: /saved video is unavailable/, transient: /saved video.*preserved/ },
            };
            assert.match(element(app, "status").textContent!, guidance["video" as "image" | "video"]["transient"]);
        });
        test(`video transient hydration does not fabricate a preview`, async (t) => {
            const app = await mount(t, options);
            assert.equal(app.document.querySelector("img, video"), null);
        });
    }
    test(`video saved hydration requests its exact ID independently of search`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        assert.deepEqual([...app.requests[0]], [["assetId", "saved"]]);
    });
    test(`video disabled host blocks the native dialog`, async (t) => {
        const app = await mount(t, { mediaType: "video" });
        app.listeners["sfcc:disabled"](true);
        await app.update();
        element(app, "choose").dispatchEvent(new app.window.MouseEvent("click"));
        await app.update();
        assert.equal(app.callbacks.length, 0);
    });
    test(`video disabled host blocks clearing`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            value: { assetId: "saved" },
            respond: () => page([summary("saved")]),
        });
        app.listeners["sfcc:disabled"](true);
        await app.update();
        element(app, "clear").dispatchEvent(new app.window.MouseEvent("click"));
        await app.update();
        assert.equal(values(app).length, 0);
    });
    test(`video dialog card stages only assetId`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            dialog: true,
            respond: () => page([summary("one")]),
        });
        cards(app)[0].click();
        await app.update();
        assert.deepEqual(plain(values(app).at(-1)?.payload), { assetId: "one" });
    });
}

test(`image dialog escapes authored labels as text`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([asset("a", "<script>bad()</script>")]),
    });
    assert.equal(cards(app)[0].textContent!.includes("<script>bad()</script>"), true);
});
test(`image dialog creates no authored script elements`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([asset("a", "<script>bad()</script>")]),
    });
    assert.equal(app.document.querySelector("script"), null);
});
test(`image dialog transforms thumbnail width`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([asset("a", "<script>bad()</script>")]),
    });
    assert.equal(new URL(cards(app)[0].querySelector("img")!.src).searchParams.get("w"), "320");
});
test(`image dialog marks the staged card pressed`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([asset("a", "<script>bad()</script>")]),
    });
    cards(app)[0].click();
    await app.update();
    assert.equal(cards(app)[0].getAttribute("aria-pressed"), "true");
});
test(`image dialog makes the staged dialog valid`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([asset("a", "<script>bad()</script>")]),
    });
    cards(app)[0].click();
    await app.update();
    assert.equal(valid(app), true);
});
{
    const summary = asset;

    test(`image pagination append`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            dialog: true,
            respond: (params) => (params.get("offset") === "24" ? page([summary("b")]) : page([summary("a")], 24)),
        });
        element(app, "more").click();
        await app.update();
        await settle();

        assert.equal(cards(app).length, 2);
    });

    test(`image pagination exhaust`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            dialog: true,
            respond: (params) => (params.get("offset") === "24" ? page([summary("b")]) : page([summary("a")], 24)),
        });
        element(app, "more").click();
        await app.update();
        await settle();

        assert.equal(element(app, "more").hidden, true);
    });

    test(`image pagination offset`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            dialog: true,
            respond: (params) => (params.get("offset") === "24" ? page([summary("b")]) : page([summary("a")], 24)),
        });
        element(app, "more").click();
        await app.update();
        await settle();

        assert.equal(app.requests.at(-1)?.get("offset"), "24");
    });
}
{
    const summary = videoAsset;

    test(`video pagination append`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            dialog: true,
            respond: (params) => (params.get("offset") === "24" ? page([summary("b")]) : page([summary("a")], 24)),
        });
        element(app, "more").click();
        await app.update();
        await settle();

        assert.equal(cards(app).length, 2);
    });

    test(`video pagination exhaust`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            dialog: true,
            respond: (params) => (params.get("offset") === "24" ? page([summary("b")]) : page([summary("a")], 24)),
        });
        element(app, "more").click();
        await app.update();
        await settle();

        assert.equal(element(app, "more").hidden, true);
    });

    test(`video pagination offset`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            dialog: true,
            respond: (params) => (params.get("offset") === "24" ? page([summary("b")]) : page([summary("a")], 24)),
        });
        element(app, "more").click();
        await app.update();
        await settle();

        assert.equal(app.requests.at(-1)?.get("offset"), "24");
    });
}

test(`video metadata card does not load unselected original media`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([videoAsset("first", "<script>Unsafe title</script>")]),
    });
    assert.equal(
        app.document.querySelectorAll("video, .contentful-asset-card img, .contentful-asset-card source").length,
        0,
    );
});
test(`video metadata card renders MIME, filename and file size`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([videoAsset("first", "<script>Unsafe title</script>")]),
    });
    assert.match(cards(app)[0].textContent!, /video\/mp4.*movie\.mp4.*2\.0 MB/);
});
test(`video metadata card renders unsafe-looking titles as text`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([videoAsset("first", "<script>Unsafe title</script>")]),
    });
    assert.match(cards(app)[0].textContent!, /<script>Unsafe title<\/script>/);
});
test(`video metadata card does not create scripts from titles`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([videoAsset("first", "<script>Unsafe title</script>")]),
    });
    assert.equal(app.document.querySelector("script"), null);
});
for (const [property, expected] of [
    ["controls", true],
    ["autoplay", false],
    ["preload", "metadata"],
    ["playsInline", true],
] as const) {
    test(`selected video player uses ${property}=${expected}`, async (t) => {
        const app = await mount(t, {
            dialog: true,
            mediaType: "video",
            respond: () => page([videoAsset("first")]),
        });
        cards(app)[0].click();
        await app.update();
        assert.equal(app.document.querySelector("video")![property], expected);
    });
}
for (const [name, read, expected] of [
    [
        "original URL",
        (app: App) => app.document.querySelector("video source")!.getAttribute("src"),
        "//videos.ctfassets.net/space/first/hash/movie.mp4",
    ],
    ["MIME", (app: App) => app.document.querySelector<HTMLSourceElement>("video source")!.type, "video/mp4"],
    ["single preview", (app: App) => app.document.querySelectorAll("video").length, 1],
] as const) {
    test(`selected video preserves ${name}`, async (t) => {
        const app = await mount(t, {
            dialog: true,
            mediaType: "video",
            respond: () => page([videoAsset("first")]),
        });
        cards(app)[0].click();
        await app.update();
        assert.equal(read(app), expected);
    });
}
test("video pagination preserves the playback node", async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: (params) =>
            params.get("offset") === "24" ? page([videoAsset("second")]) : page([videoAsset("first")], 24),
    });
    cards(app)[0].click();
    await app.update();
    const player = app.document.querySelector("video");
    assert.ok(player);
    element(app, "more").click();
    await app.update();
    await settle();
    assert.equal(cards(app).length, 2);
    assert.equal(app.document.querySelector("video"), player);
});

test(`selecting another video replaces its node`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([videoAsset("one"), videoAsset("two")]),
    });
    cards(app)[0].click();
    await app.update();
    const original = app.document.querySelector("video");
    assert.ok(original);
    cards(app)[1].click();
    await app.update();

    const replacement = app.document.querySelector("video");
    assert.ok(replacement);
    assert.notEqual(replacement, original);
});

test(`selecting another video replaces its source`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([videoAsset("one"), videoAsset("two")]),
    });
    cards(app)[0].click();
    await app.update();
    cards(app)[1].click();
    await app.update();

    assert.match(app.document.querySelector("video source")!.getAttribute("src")!, /two/);
});

test(`clear removes the video preview`, async (t) => {
    const app = await mount(t, {
        mediaType: "video",
        value: { assetId: "one" },
        respond: () => page([videoAsset("one")]),
    });

    assert.ok(app.document.querySelector("video"));
    element(app, "clear").click();
    await app.update();
    assert.equal(app.document.querySelector("video"), null);
});

test(`host-clear removes the video preview`, async (t) => {
    const app = await mount(t, {
        mediaType: "video",
        value: { assetId: "one" },
        respond: () => page([videoAsset("one")]),
    });

    assert.ok(app.document.querySelector("video"));
    app.listeners["sfcc:value"](undefined);
    await app.update();
    assert.equal(app.document.querySelector("video"), null);
});

test(`video metadata formats absent size`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([{ ...videoAsset("one"), fileSize: undefined }]),
    });
    const text = cards(app)[0].querySelector("small")!.textContent!;

    assert.equal(text, "video/mp4 · movie.mp4");
});

test(`video metadata formats ${`12 bytes`}`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([{ ...videoAsset("one"), fileSize: 12 }]),
    });
    const text = cards(app)[0].querySelector("small")!.textContent!;

    assert.equal(text.endsWith("12 B"), true);
});

test(`video metadata formats ${`2048 bytes`}`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([{ ...videoAsset("one"), fileSize: 2048 }]),
    });
    const text = cards(app)[0].querySelector("small")!.textContent!;

    assert.equal(text.endsWith("2.0 KB"), true);
});

test(`video metadata formats ${`2097152 bytes`}`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        mediaType: "video",
        respond: () => page([{ ...videoAsset("one"), fileSize: 2097152 }]),
    });
    const text = cards(app)[0].querySelector("small")!.textContent!;

    assert.equal(text.endsWith("2.0 MB"), true);
});

test(`thumbnail PNG receives transformations`, async (t) => {
    const app = await mount(t, { dialog: true, respond: () => page([asset("png")]) });
    const image = cards(app)[0].querySelector("img")!;

    assert.deepEqual(
        [...new URL(image.src).searchParams],
        [
            ["w", "320"],
            ["h", "200"],
            ["fit", "pad"],
        ],
    );
});

test(`thumbnail SVG keeps original URL`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("svg"), contentType: "image/svg+xml" }]),
    });
    const image = cards(app)[0].querySelector("img")!;

    assert.equal(image.src, { ...asset("svg"), contentType: "image/svg+xml" }.url);
});

test(`thumbnail oversized keeps original URL`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("large"), fileSize: 100_000_001 }]),
    });
    const image = cards(app)[0].querySelector("img")!;

    assert.equal(image.src, { ...asset("large"), fileSize: 100_000_001 }.url);
});

test(`thumbnail legacy metadata keeps original URL`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("legacy"), contentType: undefined, fileSize: undefined }]),
    });
    const image = cards(app)[0].querySelector("img")!;

    assert.equal(image.src, { ...asset("legacy"), contentType: undefined, fileSize: undefined }.url);
});

test(`thumbnail JPG receives transformations`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("jpg"), contentType: "image/jpg" }]),
    });
    const image = cards(app)[0].querySelector("img")!;

    assert.deepEqual(
        [...new URL(image.src).searchParams],
        [
            ["w", "320"],
            ["h", "200"],
            ["fit", "pad"],
        ],
    );
});

test(`thumbnail TIFF receives transformations`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("tiff"), contentType: "image/tiff" }]),
    });
    const image = cards(app)[0].querySelector("img")!;

    assert.deepEqual(
        [...new URL(image.src).searchParams],
        [
            ["w", "320"],
            ["h", "200"],
            ["fit", "pad"],
        ],
    );
});
const providerUrls = [
    ["EU protocol relative", "//images.eu.ctfassets.net/space/image.jpg?fm=webp#image"],
    ["signed", "https://images.secure.ctfassets.net/space/image.jpg?token=signed&policy=value"],
    ["external port", "https://media.example:8443/image.jpg?size=small#preview"],
    ["HTTP", "http://media.example/image.jpg"],
    ["lookalike host", "https://images.ctfassets.net.other.example/image.jpg"],
] as const;
for (const [name, url] of providerUrls) {
    test(`eligible ${name} thumbnail accepts the provider hostname`, async (t) => {
        const app = await mount(t, {
            dialog: true,
            respond: () => page([{ ...asset("one"), url }]),
        });
        assert.equal(new URL(cards(app)[0].querySelector("img")!.src).searchParams.get("w"), "320");
    });
    test(`${name} thumbnail suppresses referrers`, async (t) => {
        const app = await mount(t, {
            dialog: true,
            respond: () => page([{ ...asset("one"), url }]),
        });
        assert.equal(cards(app)[0].querySelector("img")!.getAttribute("referrerpolicy"), "no-referrer");
    });
}

test(`thumbnail transformation preserves format`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("one"), url: providerUrls[0][1] }]),
    });
    const parsed = new URL(cards(app)[0].querySelector("img")!.src);
    assert.equal(parsed.searchParams.get("fm"), "webp");
});

test(`thumbnail transformation preserves EU fragment`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("one"), url: providerUrls[0][1] }]),
    });
    const parsed = new URL(cards(app)[0].querySelector("img")!.src);
    assert.equal(parsed["hash"], "#image");
});

test(`thumbnail transformation preserves signature`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("one"), url: providerUrls[1][1] }]),
    });
    const parsed = new URL(cards(app)[0].querySelector("img")!.src);
    assert.equal(parsed.searchParams.get("token"), "signed");
});

test(`thumbnail transformation preserves policy`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("one"), url: providerUrls[1][1] }]),
    });
    const parsed = new URL(cards(app)[0].querySelector("img")!.src);
    assert.equal(parsed.searchParams.get("policy"), "value");
});

test(`thumbnail transformation preserves port`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("one"), url: providerUrls[2][1] }]),
    });
    const parsed = new URL(cards(app)[0].querySelector("img")!.src);
    assert.equal(parsed["port"], "8443");
});

test(`thumbnail transformation preserves existing query`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("one"), url: providerUrls[2][1] }]),
    });
    const parsed = new URL(cards(app)[0].querySelector("img")!.src);
    assert.equal(parsed.searchParams.get("size"), "small");
});

test(`thumbnail transformation preserves external fragment`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("one"), url: providerUrls[2][1] }]),
    });
    const parsed = new URL(cards(app)[0].querySelector("img")!.src);
    assert.equal(parsed["hash"], "#preview");
});

test(`thumbnail transformation preserves HTTP scheme`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: () => page([{ ...asset("one"), url: providerUrls[3][1] }]),
    });
    const parsed = new URL(cards(app)[0].querySelector("img")!.src);
    assert.equal(parsed["protocol"], "http:");
});
for (const url of ["https://[bad", "https://"]) {
    test(`unparseable ${url} preserves original URL`, async (t) => {
        const app = await mount(t, {
            value: { assetId: "saved" },
            respond: () => page([{ ...asset("saved"), url }]),
        });

        assert.equal(app.document.querySelector("img")!.getAttribute("src"), url);
    });

    test(`unparseable ${url} preserves value`, async (t) => {
        const app = await mount(t, {
            value: { assetId: "saved" },
            respond: () => page([{ ...asset("saved"), url }]),
        });

        assert.equal(values(app).length, 0);
    });

    test(`unparseable ${url} preserves validity`, async (t) => {
        const app = await mount(t, {
            value: { assetId: "saved" },
            respond: () => page([{ ...asset("saved"), url }]),
        });

        assert.equal(valid(app), true);
    });
}

test(`srcdoc panel resolves inherited-origin URLs: images`, async (t) => {
    const app = await mount(t, {
        dialog: false,
        value: { assetId: "saved" },
        respond: (params) => {
            const id = params.get("assetId") || "result";
            return page([
                {
                    ...asset(id),
                    url: `//images.ctfassets.net/space/${id}/image.png`,
                },
            ]);
        },
    });

    assert.deepEqual(
        [...app.document.querySelectorAll("img")].map((image) => ({
            origin: new URL(image.src).origin,
            width: new URL(image.src).searchParams.get("w"),
        })),
        Array(1).fill({ origin: "https://images.ctfassets.net", width: "320" }),
    );
});

test(`srcdoc panel resolves inherited-origin URLs: status`, async (t) => {
    const app = await mount(t, {
        dialog: false,
        value: { assetId: "saved" },
        respond: (params) => {
            const id = params.get("assetId") || "result";
            return page([
                {
                    ...asset(id),
                    url: `//images.ctfassets.net/space/${id}/image.png`,
                },
            ]);
        },
    });

    assert.doesNotMatch(element(app, "status").textContent!, /could not be loaded|could not be checked/);
});

test(`srcdoc panel resolves inherited-origin URLs: value`, async (t) => {
    const app = await mount(t, {
        dialog: false,
        value: { assetId: "saved" },
        respond: (params) => {
            const id = params.get("assetId") || "result";
            return page([
                {
                    ...asset(id),
                    url: `//images.ctfassets.net/space/${id}/image.png`,
                },
            ]);
        },
    });

    assert.equal(values(app).length, 0);
});

test(`srcdoc dialog resolves inherited-origin URLs: images`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        value: { assetId: "saved" },
        respond: (params) => {
            const id = params.get("assetId") || "result";
            return page([
                {
                    ...asset(id),
                    url: `//images.ctfassets.net/space/${id}/image.png`,
                },
            ]);
        },
    });

    assert.deepEqual(
        [...app.document.querySelectorAll("img")].map((image) => ({
            origin: new URL(image.src).origin,
            width: new URL(image.src).searchParams.get("w"),
        })),
        Array(2).fill({ origin: "https://images.ctfassets.net", width: "320" }),
    );
});

test(`srcdoc dialog resolves inherited-origin URLs: status`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        value: { assetId: "saved" },
        respond: (params) => {
            const id = params.get("assetId") || "result";
            return page([
                {
                    ...asset(id),
                    url: `//images.ctfassets.net/space/${id}/image.png`,
                },
            ]);
        },
    });

    assert.doesNotMatch(element(app, "status").textContent!, /could not be loaded|could not be checked/);
});

test(`srcdoc dialog resolves inherited-origin URLs: value`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        value: { assetId: "saved" },
        respond: (params) => {
            const id = params.get("assetId") || "result";
            return page([
                {
                    ...asset(id),
                    url: `//images.ctfassets.net/space/${id}/image.png`,
                },
            ]);
        },
    });

    assert.equal(values(app).length, 0);
});

const french = localization.configuration("fr_FR", {
    contentfulPicker: {
        "image.choose": "Choisir une image",
        "image.search": "Rechercher des images publiées",
        "image.searchPlaceholder": "Rechercher des images publiées...",
        "image.dialog": "Sélection d’une image Contentful",
        "image.results.one": "Sélectionnez une image parmi {0} résultat.",
        "image.results.other": "Sélectionnez une image parmi {0} résultats.",
        "image.none": "<img src=x onerror=alert(1)>",
        clear: "Effacer",
    },
});
for (const [name, read, expected] of [
    ["language", (app: App) => app.document.documentElement.lang, "fr-FR"],
    ["direction", (app: App) => app.document.documentElement.dir, "ltr"],
    ["choose", (app: App) => element(app, "choose").textContent, "Choisir une image"],
    ["clear", (app: App) => element(app, "clear").textContent, "Effacer"],
    ["literal empty caption", (app: App) => element(app, "preview").textContent, "<img src=x onerror=alert(1)>"],
    ["text-only empty caption", (app: App) => app.document.querySelector("img"), null],
] as const) {
    test(`localized media panel renders ${name}`, async (t) => {
        const app = await mount(t, { localized: french });
        assert.equal(read(app), expected);
    });
}
test("localized native modal title comes from its full message", async (t) => {
    const app = await mount(t, { localized: french });
    element(app, "choose").click();
    await app.update();
    assert.equal(
        app.events.find((event) => event.type === "sfcc:breakout")?.payload?.title,
        "Sélection d’une image Contentful",
    );
});

test(`localized dialog formats the singular result message`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        localized: french,
        respond: () => page(Array.from({ length: 1 }, (_, i) => asset(String(i)))),
    });
    assert.equal(element(app, "status").textContent, `Sélectionnez une image parmi 1 résultat.`);
});

test(`localized dialog formats the plural result message`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        localized: french,
        respond: () => page(Array.from({ length: 2 }, (_, i) => asset(String(i)))),
    });
    assert.equal(element(app, "status").textContent, `Sélectionnez une image parmi 2 résultats.`);
});
test("localized search placeholder uses the media-specific message", async (t) => {
    const app = await mount(t, { dialog: true, localized: french });
    assert.equal((element(app, "search") as HTMLInputElement).placeholder, "Rechercher des images publiées...");
});
{
    const noun = "Bild [.*+?^${}()|]";
    const localized = localization.configuration("de_DE", {
        contentfulPicker: {
            [`image.choose`]: `${noun} auswählen`,
            [`image.dialog`]: `Auswahl: ${noun}`,
            [`image.selected`]: "Ausgewählt: {0}",
            [`image.prompt`]: `${noun} auswählen und bestätigen.`,
            [`image.results.one`]: `Ein Treffer für ${noun}: {0}`,
        },
    });
    const entry = asset("saved", "Authored title");
    for (const [name, read, expected] of [
        ["choose label", (app: App) => element(app, "choose").textContent, `${noun} auswählen`],
        ["prompt", (app: App) => element(app, "status").textContent, `${noun} auswählen und bestätigen.`],
        ["authored caption", (app: App) => element(app, "selection").textContent, "Ausgewählt: Authored title"],
        ["technical ID", (app: App) => app.requests[0].get("assetId"), "saved"],
        ["media preview", (app: App) => Boolean(app.document.querySelector("img")), true],
    ] as const) {
        test(`image regex-looking translation preserves ${name}`, async (t) => {
            const app = await mount(t, {
                mediaType: "image",
                localized,
                value: { assetId: "saved" },
                respond: () => page([entry]),
            });
            assert.equal(read(app), expected);
        });
    }
    test(`image regex-looking translation preserves native modal title`, async (t) => {
        const app = await mount(t, { mediaType: "image", localized });
        element(app, "choose").click();
        await app.update();
        assert.equal(app.events.find((event) => event.type === "sfcc:breakout")?.payload?.title, `Auswahl: ${noun}`);
    });
    test(`image regex-looking translation formats dialog results`, async (t) => {
        const app = await mount(t, {
            mediaType: "image",
            localized,
            dialog: true,
            respond: () => page([entry]),
        });
        assert.equal(element(app, "status").textContent, `Ein Treffer für ${noun}: 1`);
    });
}
{
    const noun = "Film [.*+?^${}()|]";
    const localized = localization.configuration("de_DE", {
        contentfulPicker: {
            [`video.choose`]: `${noun} auswählen`,
            [`video.dialog`]: `Auswahl: ${noun}`,
            [`video.selected`]: "Ausgewählt: {0}",
            [`video.prompt`]: `${noun} auswählen und bestätigen.`,
            [`video.results.one`]: `Ein Treffer für ${noun}: {0}`,
        },
    });
    const entry = videoAsset("saved", "Authored title");
    for (const [name, read, expected] of [
        ["choose label", (app: App) => element(app, "choose").textContent, `${noun} auswählen`],
        ["prompt", (app: App) => element(app, "status").textContent, `${noun} auswählen und bestätigen.`],
        ["authored caption", (app: App) => element(app, "selection").textContent, "Ausgewählt: Authored title"],
        ["technical ID", (app: App) => app.requests[0].get("assetId"), "saved"],
        ["media preview", (app: App) => Boolean(app.document.querySelector("video source")), true],
    ] as const) {
        test(`video regex-looking translation preserves ${name}`, async (t) => {
            const app = await mount(t, {
                mediaType: "video",
                localized,
                value: { assetId: "saved" },
                respond: () => page([entry]),
            });
            assert.equal(read(app), expected);
        });
    }
    test(`video regex-looking translation preserves native modal title`, async (t) => {
        const app = await mount(t, { mediaType: "video", localized });
        element(app, "choose").click();
        await app.update();
        assert.equal(app.events.find((event) => event.type === "sfcc:breakout")?.payload?.title, `Auswahl: ${noun}`);
    });
    test(`video regex-looking translation formats dialog results`, async (t) => {
        const app = await mount(t, {
            mediaType: "video",
            localized,
            dialog: true,
            respond: () => page([entry]),
        });
        assert.equal(element(app, "status").textContent, `Ein Treffer für ${noun}: 1`);
    });
}

test(`failed retry of confirmed missing image preserves validity`, async (t) => {
    let calls = 0;
    const app = await mount(t, {
        value: { assetId: "missing" },
        respond: () => (++calls === 1 ? page([]) : { status: 503, body: {} }),
    });
    element(app, "retry").click();
    await app.update();
    await settle();

    assert.equal(valid(app), false);
});

test(`failed retry of confirmed missing image preserves guidance`, async (t) => {
    let calls = 0;
    const app = await mount(t, {
        value: { assetId: "missing" },
        respond: () => (++calls === 1 ? page([]) : { status: 503, body: {} }),
    });
    element(app, "retry").click();
    await app.update();
    await settle();

    assert.match(element(app, "status").textContent!, /preserved/);
});

for (const { label, assetId } of [
    { label: "non-string", assetId: 123 },
    { label: "blank", assetId: "   " },
]) {
    test(`${label} saved ID rejects request`, async (t) => {
        const app = await mount(t, { value: { assetId } });
        assert.equal(app.requests.length, 0);
    });
    test(`${label} saved ID rejects validity`, async (t) => {
        const app = await mount(t, { value: { assetId } });
        assert.equal(valid(app), false);
    });
    test(`${label} native Apply does not publish a selection`, async (t) => {
        const app = await mount(t);
        element(app, "choose").click();
        await app.update();
        // Inject malformed browser event data at the sandbox boundary.
        const apply = app.callbacks[0] as (event: unknown) => void;
        apply({ type: "sfcc:breakoutApply", value: { assetId } });
        assert.equal(values(app).length, 0);
    });
}

for (const { name, initial, value, expected } of [
    { name: "non-string ID", initial: null, value: { assetId: 123 }, expected: false },
    { name: "blank ID", initial: null, value: { assetId: "   " }, expected: false },
    { name: "missing ID", initial: null, value: {}, expected: false },
    { name: "explicit null", initial: { assetId: 123 }, value: null, expected: true },
    { name: "undefined value", initial: { assetId: 123 }, value: undefined, expected: true },
]) {
    test(`optional asset host update preserves validity for ${name}`, async (t) => {
        const app = await mount(t, { required: false, value: initial });
        app.listeners["sfcc:value"](value);
        await app.update();
        await settle();
        assert.equal(valid(app), expected);
    });
}

test(`panel host requiredness preserves its selection rule`, async (t) => {
    const app = await mount(t, { dialog: false });
    app.listeners["sfcc:required"](false);
    await app.update();
    assert.equal(valid(app), true);
});
test(`panel host re-enable restores choose control`, async (t) => {
    const app = await mount(t, { dialog: false });
    app.listeners["sfcc:disabled"](true);
    await app.update();
    app.listeners["sfcc:disabled"](false);
    await app.update();
    await settle();
    assert.equal((element(app, "choose") as HTMLButtonElement).disabled, false);
});

test(`dialog host requiredness preserves its selection rule`, async (t) => {
    const app = await mount(t, { dialog: true });
    app.listeners["sfcc:required"](false);
    await app.update();
    assert.equal(valid(app), false);
});
test(`dialog host re-enable restores choose control`, async (t) => {
    const app = await mount(t, { dialog: true });
    app.listeners["sfcc:disabled"](true);
    await app.update();
    app.listeners["sfcc:disabled"](false);
    await app.update();
    await settle();
    assert.equal((element(app, "choose") as HTMLButtonElement).disabled, false);
});
test("pending native modal blocks duplicate choose", async (t) => {
    const app = await mount(t);
    element(app, "choose").click();
    await app.update();
    element(app, "choose").dispatchEvent(new app.window.MouseEvent("click"));
    await app.update();
    assert.equal(app.callbacks.length, 1);
});
test("pending native modal blocks clear", async (t) => {
    const app = await mount(t, {
        value: { assetId: "saved" },
        respond: () => page([asset("saved")]),
    });
    element(app, "choose").click();
    await app.update();
    element(app, "clear").dispatchEvent(new app.window.MouseEvent("click"));
    await app.update();
    assert.equal(values(app).length, 0);
});
test("failed dialog discovery retries search", async (t) => {
    let failed = true;
    const app = await mount(t, {
        dialog: true,
        respond: () => (failed ? { status: 503, body: {} } : page([asset("ok")])),
    });
    failed = false;
    element(app, "retry").click();
    await app.update();
    await settle();
    assert.equal(cards(app)[0].querySelector("span")!.textContent, "ok");
});

test(`initialization failure prevents use: requests`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        config: { error: "Fixed initialization failure" },
    });

    assert.equal(app.requests.length, 0);
});

test(`initialization failure prevents use: message`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        config: { error: "Fixed initialization failure" },
    });

    assert.match(app.document.body.textContent!, /Fixed initialization failure/);
});

test("native transport invalidates an incomplete host reinitialization", async (t) => {
    const app = await mount(t, { nativeTransport: true, required: false });
    assert.equal(valid(app), true);
    app.listeners["sfcc:ready"]({ config: {}, value: null, isRequired: false, isDisabled: false });
    await app.update();
    assert.equal(valid(app), false);
});

test(`clear ignores late saved hydration: preview`, async (t) => {
    const completion = deferred<ReturnType<typeof page>>();
    const app = await mount(t, {
        value: { assetId: "old" },
        respond: () => completion.promise,
    });
    element(app, "clear").click();
    await app.update();
    completion.resolve(page([asset("old")]));
    await settle();

    assert.equal(app.document.querySelector("img"), null);
});

test(`clear ignores late saved hydration: caption`, async (t) => {
    const completion = deferred<ReturnType<typeof page>>();
    const app = await mount(t, {
        value: { assetId: "old" },
        respond: () => completion.promise,
    });
    element(app, "clear").click();
    await app.update();
    completion.resolve(page([asset("old")]));
    await settle();

    assert.match(element(app, "preview").textContent!, /No image selected/);
});
test("search query supersedes late results from the previous query", async (t) => {
    const old = deferred<ReturnType<typeof page>>();
    const app = await mount(t, {
        dialog: true,
        respond: (params) => (params.get("q") === "" ? old.promise : page([asset("new")])),
    });
    const input = element(app, "search") as HTMLInputElement;
    input.value = "new";
    input.dispatchEvent(new app.window.Event("input"));
    await app.update();
    app.runTimers();
    await settle();
    old.resolve(page([asset("stale")]));
    await settle();
    assert.equal(cards(app)[0].querySelector("span")!.textContent, "new");
});

test(`host value and disabled changes invalidate pending requests: stale search`, async (t) => {
    const pending: ReturnType<typeof deferred<ReturnType<typeof page>>>[] = [];
    const app = await mount(t, {
        dialog: true,
        value: { assetId: "old" },
        transport: {
            request() {
                const completion = deferred<ReturnType<typeof page>>();
                pending.push(completion);
                return completion.promise;
            },
        },
    });
    app.listeners["sfcc:value"]({ assetId: "new" });
    await app.update();
    pending[0].resolve(page([asset("old")]));
    pending[1].resolve(page([asset("stale-search")]));
    app.listeners["sfcc:disabled"](true);
    await app.update();
    pending[2].resolve(page([asset("new")]));
    await settle();

    assert.equal(app.document.body.textContent!.includes("stale-search"), false);
});

test(`host value and disabled changes invalidate pending requests: value echo`, async (t) => {
    const pending: ReturnType<typeof deferred<ReturnType<typeof page>>>[] = [];
    const app = await mount(t, {
        dialog: true,
        value: { assetId: "old" },
        transport: {
            request() {
                const completion = deferred<ReturnType<typeof page>>();
                pending.push(completion);
                return completion.promise;
            },
        },
    });
    app.listeners["sfcc:value"]({ assetId: "new" });
    await app.update();
    pending[0].resolve(page([asset("old")]));
    pending[1].resolve(page([asset("stale-search")]));
    app.listeners["sfcc:disabled"](true);
    await app.update();
    pending[2].resolve(page([asset("new")]));
    await settle();

    assert.equal(values(app).length, 0);
});
test("host disabling aborts the active lookup signal", async (t) => {
    const completion = deferred<ReturnType<typeof page>>();
    const app = await mount(t, {
        dialog: true,
        respond: () => completion.promise,
    });
    app.listeners["sfcc:disabled"](true);
    await app.update();
    assert.equal(app.signals[0]?.aborted, true);
});

test(`IME search lifecycle composing`, async (t) => {
    const app = await mount(t, { dialog: true });
    const before = app.requests.length;
    const input = element(app, "search") as HTMLInputElement;
    input.value = "夏";
    input.dispatchEvent(new app.window.InputEvent("input", { isComposing: true }));
    await app.update();

    app.runTimers();
    await settle();

    assert.equal(app.requests.length, before);
});

test(`IME search lifecycle complete`, async (t) => {
    const app = await mount(t, { dialog: true });
    const input = element(app, "search") as HTMLInputElement;
    input.value = "夏";
    input.dispatchEvent(new app.window.InputEvent("input", { isComposing: true }));
    await app.update();

    input.dispatchEvent(new app.window.CompositionEvent("compositionend"));
    await app.update();

    app.runTimers();
    await settle();

    assert.equal(app.requests.at(-1)?.get("q"), "夏");
});

test(`IME search lifecycle pagehide`, async (t) => {
    const app = await mount(t, { dialog: true });
    const before = app.requests.length;
    const input = element(app, "search") as HTMLInputElement;
    input.value = "夏";
    input.dispatchEvent(new app.window.InputEvent("input", { isComposing: true }));
    await app.update();

    input.dispatchEvent(new app.window.CompositionEvent("compositionend"));
    await app.update();

    app.window.dispatchEvent(new app.window.Event("pagehide"));
    app.runTimers();
    await settle();

    assert.equal(app.requests.length, before);
});

test(`search cancellation does not display a lookup failure`, async (t) => {
    const app = await mount(t, {
        dialog: true,
        value: null,
        transport: {
            request: () => Promise.reject(Object.assign(new Error("Cancelled"), { name: "AbortError" })),
        },
    });
    assert.doesNotMatch(element(app, "status").textContent!, /could not|preserved/);
});

test(`hydration cancellation does not display a lookup failure`, async (t) => {
    const app = await mount(t, {
        dialog: false,
        value: { assetId: "saved" },
        transport: {
            request: () => Promise.reject(Object.assign(new Error("Cancelled"), { name: "AbortError" })),
        },
    });
    assert.doesNotMatch(element(app, "status").textContent!, /could not|preserved/);
});

test("video trigger uses the complete English choose label", async (t) => {
    const app = await mount(t, { mediaType: "video" });
    assert.equal(element(app, "choose").textContent, "Choose Video");
});

for (const { mediaType, summary } of [
    { mediaType: "image", summary: asset },
    { mediaType: "video", summary: videoAsset },
]) {
    test(`${mediaType} hydrates an opaque dotted saved ID`, async (t) => {
        const app = await mount(t, {
            mediaType,
            value: { assetId: "saved.asset" },
            respond: () => page([summary("saved.asset")]),
        });
        assert.deepEqual([...app.requests[0]], [["assetId", "saved.asset"]]);
    });
    test(`${mediaType} native Apply persists an opaque dotted ID`, async (t) => {
        const app = await mount(t, { mediaType });
        element(app, "choose").click();
        await app.update();
        app.callbacks[0]({ type: "sfcc:breakoutApply", value: { assetId: "new.asset" } });
        await app.update();
        assert.deepEqual(plain(values(app).at(-1)?.payload), { assetId: "new.asset" });
    });
}

test("media selection explicitly focuses its stable result card", async (t) => {
    const app = await mount(t, { dialog: true, respond: () => page([asset("first")]) });
    const card = cards(app)[0];
    card.click();
    await app.update();
    assert.equal(app.document.activeElement, card);
});

test("media pagination preserves the existing result card node", async (t) => {
    const app = await mount(t, {
        dialog: true,
        respond: (parameters) =>
            parameters.get("offset") === "24" ? page([asset("second")]) : page([asset("first")], 24),
    });
    const card = cards(app)[0];
    assert.ok(card);
    element(app, "more").click();
    await settle();
    assert.equal(cards(app).length, 2);
    assert.equal(cards(app)[0], card);
});

test("media disabled host rejects synthetic selection events", async (t) => {
    const app = await mount(t, { dialog: true, respond: () => page([asset("first")]) });
    app.listeners["sfcc:disabled"](true);
    await app.update();
    cards(app)[0].dispatchEvent(new app.window.MouseEvent("click"));
    assert.equal(values(app).length, 0);
});

test("media configuration failure rejects a detached result's selection event", async (t) => {
    const app = await mount(t, { dialog: true, respond: () => page([asset("first")]) });
    const card = cards(app)[0];
    app.listeners["sfcc:ready"]({ config: { error: "Unavailable" }, value: null, isRequired: true });
    await app.update();
    card.dispatchEvent(new app.window.MouseEvent("click"));
    assert.equal(values(app).length, 0);
});

test("media disconnect cancels queued searches", async (t) => {
    const app = await mount(t, { dialog: true, respond: () => page([]) });
    const input = element(app, "search") as HTMLInputElement;
    input.value = "dismissed";
    input.dispatchEvent(new app.window.InputEvent("input"));
    app.document.querySelector("contentful-asset-editor")!.remove();
    app.runTimers();
    await settle();
    assert.equal(
        app.requests.some((request) => request.get("q") === "dismissed"),
        false,
    );
});
