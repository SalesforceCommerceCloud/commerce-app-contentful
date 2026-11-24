"use strict";

/**
 * Verify the local fallback blueprint and shared multi-asset provisioning workflow.
 * Stateful CMA mocks cover collisions/publication/resume, not live schema acceptance,
 * image processing, Delivery visibility or the current contents of a merchant catalog.
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { blueprint, PAGE_ID } = require("../../scripts/seed-contentful-home.cjs");
const { apply } = require("../../scripts/contentful-demo.cjs");
const { provider } = require("../helpers/contentful-cma.cjs");
const options = { spaceId: "space", environmentId: "main", token: "private-management-token" };
const remote = "/spaces/space/environments/release";
async function fixture(t) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "contentful-home-seed-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const card = (name) => ({
        title: name,
        description: `${name} body`,
        imageAlt: `${name} image`,
        ctaText: `Shop ${name}`,
        ctaAriaLabel: `Visit ${name}`,
    });
    const home = {
        meta: { title: "Store", description: "Store description" },
        hero: Object.fromEntries(
            [1, 2, 3, 4].map((number) => [
                `slide${number}`,
                { ...card(`Slide ${number}`), subtitle: `Subtitle ${number}` },
            ]),
        ),
        featuredProducts: { title: "Featured products", shopAll: "Shop all", loadFailed: "Products unavailable" },
        categoryGrid: {
            title: "Categories",
            description: "Category description",
            loadFailed: "Categories unavailable",
        },
        featuredContent: {
            women: card("Women"),
            men: card("Men"),
            styleForRealLife: { title: "Our style", description: "First paragraph.\n\nSecond paragraph." },
        },
    };
    await fs.mkdir(path.join(root, "src/locales/en-US"), { recursive: true });
    await fs.writeFile(path.join(root, "src/locales/en-US/translations.json"), JSON.stringify({ home }));
    await fs.mkdir(path.join(root, "public/images"), { recursive: true });
    for (let number = 1; number <= 4; number++) {
        await fs.writeFile(path.join(root, `public/images/hero-0${number}.webp`), `image-${number}`);
    }
    return { root, home, plan: await blueprint(root, "en-US") };
}

test("homepage seed reproduces richer fallback composition, source copy, CTAs and four distinct assets", async (t) => {
    const { plan, home } = await fixture(t);
    assert.equal(plan.models.length, 8);
    assert.equal(plan.entries.length, 12);
    assert.equal(plan.assets.length, 4);
    assert.equal(new Set(plan.assets.map((asset) => asset.description)).size, 4);
    assert.equal(plan.sourcePageId, "homepage-fallback");
    assert.equal(plan.entries.at(-1).id, PAGE_ID);
    assert.deepEqual(
        plan.entries.at(-1).fields.sections.map((ref) => ref.sys.id),
        ["heroes", "products", "categories", "collections", "story"].map((name) => `${PAGE_ID}-${name}`),
    );
    const slide = plan.entries[0].fields;
    assert.equal(slide.title, home.hero.slide1.title);
    assert.equal(slide.ctaAriaLabel, home.hero.slide1.ctaAriaLabel);
    assert.equal(slide.ctaLink, "/category/root");
    assert.equal(plan.entries.find((item) => item.id.endsWith("heroes")).fields.autoPlayInterval, 6000);
    assert.equal(plan.entries.find((item) => item.id === `${PAGE_ID}-men`).fields.buttonLink, "/category/mens");
    assert.equal(
        plan.entries.find((item) => item.id.endsWith("story")).fields.body,
        home.featuredContent.styleForRealLife.description,
    );
});

test("shared provisioning publishes all homepage assets before dependent entries and a repeated run only reads", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    const receipt = await apply(plan, options, { fetch: p.fetch, pause: async () => {} });
    assert.equal(receipt.pageId, PAGE_ID);
    assert.equal(receipt.assetIds.length, 4);
    const firstEntry = p.calls.findIndex((call) => call.method === "PUT" && /\/entries\//.test(call.route));
    const assetPublications = p.calls
        .map((call, index) => ({ ...call, index }))
        .filter((call) => /\/assets\/.*\/published$/.test(call.route))
        .map((call) => call.index);
    assert.equal(assetPublications.length, 4);
    assert.ok(assetPublications.every((index) => index < firstEntry));
    const rootPublication = p.calls.findIndex((call) => call.route === `${remote}/entries/${PAGE_ID}/published`);
    assert.ok(p.calls.slice(rootPublication + 1).every((call) => call.method === "GET"));
    const before = p.calls.length;
    await apply(plan, options, { fetch: p.fetch, pause: async () => {} });
    assert.ok(p.calls.slice(before).every((call) => call.method === "GET"));
});

test("an interrupted second asset can resume without duplicate uploads or resource creation", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    const second = plan.assets[1].id;
    p.fail({ route: `${remote}/assets/${second}/published`, method: "PUT", status: 500 });
    await assert.rejects(() => apply(plan, options, { fetch: p.fetch, pause: async () => {} }), /HTTP 500/);
    assert.equal(p.calls.filter((call) => call.route.endsWith("/uploads")).length, 2);
    p.fail(null);
    await apply(plan, options, { fetch: p.fetch, pause: async () => {} });
    assert.equal(p.calls.filter((call) => call.route.endsWith("/uploads")).length, 4);
    assert.deepEqual(
        plan.assets.map(
            (asset) =>
                p.calls.filter((call) => call.method === "PUT" && call.route === `${remote}/assets/${asset.id}`).length,
        ),
        [1, 1, 1, 1],
    );
    assert.ok(p.state.get(`${remote}/entries/${PAGE_ID}`).sys.publishedVersion);
});

test("a collision on the last image prevents every provisioning mutation", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    p.state.set(`${remote}/assets/${plan.assets.at(-1).id}`, {
        sys: {},
        fields: { title: { "en-US": "Existing editorial image" } },
    });
    await assert.rejects(() => apply(plan, options, { fetch: p.fetch }), /Asset collision/);
    assert.ok(p.calls.every((call) => call.method === "GET"));
});

test("provisioning validates the default locale across all CMA locale pages", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    const fetch = async (url, args) => {
        const parsed = new URL(url);
        if (parsed.pathname.endsWith("/locales")) {
            return Response.json({
                total: 2,
                items: [
                    Number(parsed.searchParams.get("skip"))
                        ? { code: "en-US", default: true }
                        : { code: "fr-FR", default: false },
                ],
            });
        }
        return p.fetch(url, args);
    };
    const result = await apply(plan, options, { fetch, pause: async () => {} });
    assert.equal(result.locale, "en-US");
});

test("homepage blueprint rejects invalid locale and incomplete translations", async (t) => {
    const { root } = await fixture(t);
    await assert.rejects(() => blueprint(root, "../outside"), /valid --locale/);
});

for (const [caseName, value] of [
    ["undefined", undefined],
    ['" "', " "],
]) {
    test(`homepage blueprint rejects invalid locale and incomplete translations: ${caseName}`, async (t) => {
        const { root, home } = await fixture(t);
        await assert.rejects(() => blueprint(root, "../outside"), /valid --locale/);
        {
            home.hero.slide1.title = value;
            await fs.writeFile(path.join(root, "src/locales/en-US/translations.json"), JSON.stringify({ home }));
            await assert.rejects(() => blueprint(root, "en-US"), /translations are incomplete/);
        }
    });
}
