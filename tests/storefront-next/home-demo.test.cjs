"use strict";

/**
 * Exercise the real mapping/tree and Commerce orchestration with mocked external APIs
 * and native views. Cover occurrence identity, request isolation, safe section failures,
 * inspector provenance and route policy; native UI and actual streaming remain consumer checks.
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const overlay = path.resolve(__dirname, "../../package/storefront-next");
const lib = "src/extensions/contentful/lib/";
const copy = (value) => JSON.parse(JSON.stringify(value));
function load(relative, mocks = {}) {
    const file = path.join(overlay, relative);
    const module = { exports: {} };
    const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            esModuleInterop: false,
            ignoreDeprecations: "6.0",
            target: ts.ScriptTarget.ES2022,
            jsx: ts.JsxEmit.ReactJSX,
            experimentalDecorators: true,
        },
    }).outputText;
    vm.runInNewContext(source, {
        module,
        exports: module.exports,
        URL,
        Request,
        Response,
        require(id) {
            if (id === "react-i18next") {
                return { useTranslation: () => ({ t: (key) => key }) };
            }
            if (id in mocks) {
                return mocks[id];
            }
            if (id === "react") {
                return React;
            }
            if (id === "react/jsx-runtime") {
                return require("react/jsx-runtime");
            }
            if (id.startsWith("@/lib/decorators/")) {
                return { Component: () => (value) => value, RegionDefinition: () => (value) => value };
            }
            throw new Error(`Unexpected import ${id} in ${relative}`);
        },
    });
    return module.exports;
}
const constants = load(`${lib}home-demo.ts`);
const tree = load(`${lib}component-tree.ts`);
const componentTree = (data) => tree.createContentfulComponentTree(data, constants.CONTENTFUL_HOME_OWNER_ID);
const product = (categoryId = "root", limit = 12) => ({
    renderer: "Contentful.homeProducts",
    props: { title: "Featured products", categoryId, limit, failureMessage: "Products unavailable" },
});
const categories = (parentId = "root") => ({
    renderer: "Contentful.homeCategories",
    props: { title: "Popular categories", parentId, failureMessage: "Categories unavailable" },
});
const page = (components) => ({
    renderer: "Contentful.homePage",
    props: {
        title: "Contentful homepage",
        metaDescription: "Store description",
        socialImageUrl: "//images.ctfassets.net/hero.webp",
    },
    regions: [{ id: "sections", components }],
});
function commerceHarness({
    fetchProducts = (params) => Promise.resolve({ hits: [{ productId: params.categoryId }] }),
    fetchCategories = (parentId) => Promise.resolve([{ id: parentId }]),
} = {}) {
    const calls = [],
        events = [],
        contextKeys = [],
        requestContexts = [];
    const context = {
        get: (key) => {
            contextKeys.push(key);
            return { currency: "CAD" };
        },
    };
    const api = load(`${lib}home-commerce.server.ts`, {
        "@salesforce/storefront-next-runtime/site-context": { siteContext: "site-context" },
        "@/components/product-carousel/loaders": {
            fetchCarouselProducts: (actual, params) => {
                requestContexts.push(actual);
                calls.push({ kind: "products", ...params });
                return fetchProducts(params);
            },
        },
        "@/lib/api/categories.server": {
            fetchCategories: (actual, parentId, levels) => {
                requestContexts.push(actual);
                calls.push({ kind: "categories", parentId, levels });
                return fetchCategories(parentId);
            },
        },
        "@/lib/logger.server": { getLogger: () => ({ warn: (event, metadata) => events.push({ event, metadata }) }) },
        "./home-demo": constants,
    });
    return { ...api, calls, events, context, contextKeys, requestContexts };
}

/** Representative flattened CDA response; all linking/mapping uses the production adapter. */
function mappedHomepage({ inspect = false, additionalSections = [] } = {}) {
    const mappings = load(`${lib}mappings.ts`).parseMappings(
        JSON.parse(fs.readFileSync(path.join(overlay, "src/extensions/contentful/config/model-mappings.json"), "utf8")),
    );
    const link = (id, linkType = "Entry") => ({ sys: { type: "Link", linkType, id } });
    const entry = (id, suffix, fields) => ({
        sys: { id, contentType: { sys: { id: `sfnextDemoHome${suffix}` } } },
        fields,
    });
    const slides = [1, 2, 3, 4].map((number) =>
        entry(`slide-${number}`, "HeroSlide", {
            title: `Slide ${number}`,
            subtitle: `Subtitle ${number}`,
            image: link(`image-${number}`, "Asset"),
            imageAlt: `Image ${number}`,
            ctaText: "Shop",
            ctaLink: "/category/root",
            ctaAriaLabel: `Shop slide ${number}`,
            overlayPosition: "Middle Center",
            overlayAlignment: "center",
        }),
    );
    const cards = ["Women", "Men"].map((title, index) =>
        entry(`card-${index}`, "Card", {
            title,
            description: `Collection ${title}`,
            image: link(`image-${index + 3}`, "Asset"),
            imageAlt: `${title} collection`,
            buttonText: "Explore",
            buttonLink: `/category/${title.toLowerCase()}`,
            buttonAriaLabel: `Explore ${title}`,
        }),
    );
    const sections = [
        entry("heroes", "HeroCarousel", {
            internalName: "Carousel",
            autoPlay: true,
            autoPlayInterval: 6000,
            showNavigation: true,
            showDots: true,
            slides: slides.map((item) => link(item.sys.id)),
        }),
        entry("products", "Products", {
            title: "Featured products",
            categoryId: "womens",
            limit: 6,
            shopAllUrl: "/category/womens",
            shopAllText: "Shop all",
            failureMessage: "Products unavailable",
        }),
        entry("categories", "Categories", {
            title: "Popular categories",
            subtitle: "Shop by category",
            parentId: "mens",
            failureMessage: "Categories unavailable",
        }),
        entry("cards", "CardGrid", { internalName: "Collections", cards: cards.map((item) => link(item.sys.id)) }),
        entry("story", "Text", { heading: "Style for Real Life", body: "First paragraph\n\nSecond paragraph" }),
    ];
    const root = entry(constants.CONTENTFUL_HOME_ENTRY_ID, "", {
        title: "Contentful homepage",
        metaDescription: "Store description",
        socialImage: link("image-1", "Asset"),
        sections: [...sections.map((item) => link(item.sys.id)), ...additionalSections.map((id) => link(id))],
    });
    const entries = new Map([...slides, ...cards, ...sections, root].map((item) => [item.sys.id, item]));
    const assets = new Map(
        [1, 2, 3, 4].map((number) => [
            `image-${number}`,
            {
                sys: { id: `image-${number}` },
                fields: {
                    file: {
                        url: `//images.ctfassets.net/${number}.webp`,
                        details: { image: { width: 1920, height: 1080 } },
                    },
                },
            },
        ]),
    );
    const adapter = load(`${lib}props.ts`);
    return adapter.adaptContentfulProps(root, assets, mappings, entries, undefined, inspect);
}

test("homepage mapping preserves authored order, complete images, repeated occurrences and inspector provenance", () => {
    const data = mappedHomepage({ inspect: true, additionalSections: ["products"] });
    assert.deepEqual(copy(data.regions[0].components.map((item) => item.renderer)), [
        "Contentful.homeHeroCarousel",
        "Contentful.homeProducts",
        "Contentful.homeCategories",
        "Contentful.homeCardGrid",
        "Contentful.homeText",
        "Contentful.homeProducts",
    ]);
    const slides = data.regions[0].components[0].regions[0].components;
    assert.equal(slides.length, 4);
    assert.equal(slides[0].props.imageUrl.url, "//images.ctfassets.net/1.webp");
    assert.equal(slides[0].props.imageUrl.details.image.width, 1920);
    assert.deepEqual(copy(slides[0].source.fields.imageUrl), { assetId: "image-1", fieldId: "file" });
    assert.equal(data.regions[0].components[3].regions[0].components.length, 2);
    const occurrence = componentTree(data);
    const first = occurrence.regions[0].components[1],
        repeated = occurrence.regions[0].components[5];
    assert.notEqual(first.id, repeated.id);
    assert.equal(first.contentfulSource.entryId, repeated.contentfulSource.entryId);
    assert.equal(mappedHomepage().source, undefined, "Published shopper data does not contain inspector provenance");
});

test("commerce follows mapped sections and occurrence IDs, defers work and refetches each invocation", async () => {
    const data = mappedHomepage({ additionalSections: ["products"] });
    const h = commerceHarness();
    const pending = h.loadContentfulHomeCommerce(data, h.context);
    assert.equal(h.calls.length, 0, "Request work starts in handled promises, not before the loader returns");
    const firstTree = componentTree(data);
    const expected = firstTree.regions[0].components.filter((item) => /homeProducts|homeCategories/.test(item.typeId));
    assert.deepEqual(Object.keys(pending), copy(expected.map((item) => item.id)));
    assert.ok(Object.values(pending).every((value) => typeof value.then === "function"));
    const result = await Promise.all(Object.values(pending));
    assert.deepEqual(copy(result.map((item) => item.kind)), ["products", "categories", "products"]);
    assert.deepEqual(h.calls, [
        { kind: "products", categoryId: "womens", limit: 6, currency: "CAD" },
        { kind: "categories", parentId: "mens", levels: 1 },
        { kind: "products", categoryId: "womens", limit: 6, currency: "CAD" },
    ]);
    const again = h.loadContentfulHomeCommerce(data, h.context);
    assert.notEqual(Object.values(again)[0], Object.values(pending)[0]);
    await Promise.all(Object.values(again));
    assert.equal(h.calls.length, 6, "No process-local commerce cache or reference-ID coalescing");

    assert.ok(h.contextKeys.every((key) => key === "site-context"));
    assert.ok(h.requestContexts.every((actual) => actual === h.context));
});

test("authored commerce queries enforce category/limit bounds and cap request count independently", async () => {
    const h = commerceHarness();
    const invalid = [
        product("", 12),
        product("root", 0),
        product("root", 25),
        product("root", 1.5),
        product("root", "4"),
        categories("x".repeat(257)),
    ];
    assert.ok(
        (await Promise.all(Object.values(h.loadContentfulHomeCommerce(page(invalid), h.context)))).every(
            (item) => item.kind === "unavailable",
        ),
    );
    assert.equal(h.calls.length, 0);
    const pending = h.loadContentfulHomeCommerce(
        page(Array.from({ length: 15 }, () => product("root", 24))),
        h.context,
    );
    const results = await Promise.all(Object.values(pending));
    assert.equal(h.calls.length, 12);
    assert.equal(results.filter((item) => item.kind === "unavailable").length, 3);
    assert.ok(
        h.events.every(
            (item) =>
                item.event === "contentful.home.commerce.unavailable" &&
                item.metadata.reason === "invalid_configuration",
        ),
    );

    assert.ok(h.contextKeys.every((key) => key === "site-context"));
    assert.ok(h.requestContexts.every((actual) => actual === h.context));
});

test("sync and asynchronous Commerce failures resolve unavailable safely without delaying or rejecting other sections", async () => {
    const h = commerceHarness({
        fetchProducts: () => {
            throw new Error("private exception and product content");
        },
        fetchCategories: () => Promise.reject(new Error("private upstream response")),
    });
    const pending = h.loadContentfulHomeCommerce(page([product(), categories()]), h.context);
    assert.deepEqual(copy(await Promise.all(Object.values(pending))), [
        { kind: "unavailable" },
        { kind: "unavailable" },
    ]);
    assert.equal(h.events.length, 2);
    assert.ok(h.events.every((item) => item.metadata.reason === "request_failed"));
    assert.equal(JSON.stringify(h.events).includes("private"), false);

    assert.ok(h.contextKeys.every((key) => key === "site-context"));
    assert.ok(h.requestContexts.every((actual) => actual === h.context));
});

function viewHarness({ awaitResult = ({ resolve, children }, resolved) => children(resolved.get(resolve)) } = {}) {
    const preview = load(`${lib}content-preview.tsx`);
    const commerce = load(`${lib}home-commerce.tsx`);
    const resolved = new Map();
    const renderers = {};
    const native = {};
    const capture = (name, render) => (props) => {
        (native[name] ??= []).push(props);
        return render(props);
    };
    const Region = ({ component, regionId }) =>
        React.createElement(
            React.Fragment,
            null,
            ...(component.regions.find((region) => region.id === regionId)?.components || []).map((child) =>
                React.createElement(renderers[child.typeId], { ...child.data, component: child, key: child.id }),
            ),
        );
    const common = {
        "@/extensions/contentful/lib/content-preview": preview,
        "@/extensions/contentful/lib/home-commerce": commerce,
        "@/components/region": { Region },
        "react-router": {
            Await: (props) => awaitResult(props, resolved),
        },
        "@/components/content-card": {
            default: capture(
                "card",
                ({ title, description, imageUrl, imageAlt, buttonText, buttonLink, buttonAriaLabel, ...props }) =>
                    React.createElement(
                        "article",
                        {
                            "data-card": title,
                            className: props.className,
                            ...Object.fromEntries(
                                Object.entries(props).filter(([key]) => key.startsWith("data-contentful-")),
                            ),
                        },
                        React.createElement("h3", null, title),
                        React.createElement("p", null, description),
                        imageUrl && React.createElement("img", { src: imageUrl, alt: imageAlt }),
                        buttonLink &&
                            React.createElement("a", { href: buttonLink, "aria-label": buttonAriaLabel }, buttonText),
                    ),
            ),
        },
        "@/components/hero-carousel": {
            default: capture("carousel", ({ component }) =>
                React.createElement(
                    "div",
                    { "data-carousel": true },
                    React.createElement(Region, { component, regionId: "slides" }),
                ),
            ),
        },
        "@/components/hero": {
            default: capture("hero", ({ title, imageUrl, imageAlt, ctaText, ctaLink, ctaAriaLabel }) =>
                React.createElement(
                    "div",
                    { "data-hero": title },
                    React.createElement("img", { src: imageUrl.url, alt: imageAlt }),
                    React.createElement("a", { href: ctaLink, "aria-label": ctaAriaLabel }, ctaText),
                ),
            ),
        },
        "@/components/product-carousel/carousel": {
            ProductCarouselWithData: capture("products", ({ data, title, shopAllUrl, shopAllText }) =>
                React.createElement(
                    "div",
                    { "data-products": title },
                    data.hits[0].productId,
                    React.createElement("a", { href: shopAllUrl }, shopAllText),
                ),
            ),
        },
        "@/components/product-carousel": {
            ProductCarouselSkeleton: () => React.createElement("div", null, "Product skeleton"),
        },
        "@/components/home/popular-categories": {
            default: capture("categories", ({ data, title, subtitle }) =>
                React.createElement("div", { "data-categories": title }, subtitle, data[0].id),
            ),
        },
    };
    for (const [suffix, folder] of [
        ["Page", "page"],
        ["HeroCarousel", "hero-carousel"],
        ["HeroSlide", "hero-slide"],
        ["Products", "products"],
        ["Categories", "categories"],
        ["CardGrid", "card-grid"],
        ["Card", "card"],
        ["Text", "text"],
    ]) {
        renderers[`Contentful.home${suffix}`] = load(
            `src/components/contentful-home-${folder}/index.tsx`,
            common,
        ).default;
    }
    const prepare = async (pending) => {
        await Promise.all(
            Object.values(pending).map(async (promise) => {
                resolved.set(promise, await promise);
            }),
        );
    };
    const render = (content, pending, enabled = false) =>
        renderToStaticMarkup(
            React.createElement(
                preview.ContentPreviewContext.Provider,
                {
                    value: {
                        enabled,
                        locale: "en-US",
                        tagField: ({ entryId, assetId, fieldId, locale }) => ({
                            "data-contentful-entry-id": entryId || assetId,
                            "data-contentful-field-id": fieldId,
                            "data-contentful-locale": locale,
                        }),
                    },
                },
                React.createElement(
                    commerce.ContentfulHomeCommerceContext.Provider,
                    { value: pending },
                    React.createElement(renderers["Contentful.homePage"], {
                        ...content.props,
                        component: componentTree(content),
                    }),
                ),
            ),
        );
    return { renderers, native, commerce, resolved, prepare, render };
}

test("actual homepage views SSR ordered sections with live Commerce data and native view options", async () => {
    const content = mappedHomepage({ inspect: true });
    const h = commerceHarness(),
        views = viewHarness();
    const pending = h.loadContentfulHomeCommerce(content, h.context);
    await views.prepare(pending);
    assert.ok(Object.keys(pending).every(Boolean));
    const html = views.render(content, pending, true);
    assert.equal((html.match(/data-hero=/g) || []).length, 4);
    assert.equal((html.match(/data-card=/g) || []).length, 3);
    assert.ok(html.indexOf('data-carousel="true"') < html.indexOf('data-products="Featured products"'));
    assert.ok(html.indexOf('data-products="Featured products"') < html.indexOf('data-categories="Popular categories"'));
    assert.ok(html.indexOf('data-categories="Popular categories"') < html.indexOf('data-card="Women"'));
    assert.ok(html.indexOf('data-card="Men"') < html.indexOf('data-card="Style for Real Life"'));
    assert.ok(html.includes('aria-label="Shop slide 1"'));
    assert.ok(html.includes('aria-label="Explore Women"'));
    assert.ok(html.includes('data-contentful-entry-id="products"'));
    assert.ok(html.includes('data-contentful-entry-id="slide-1"'));
    assert.equal(views.native.carousel[0].autoPlayInterval, 6000);
    assert.equal(views.native.carousel[0].showNavigation, true);
    assert.equal(views.native.hero[0].imageUrl.url, "//images.ctfassets.net/1.webp");
    assert.ok(
        views.native.hero.every((props) => props.headingLevel === 2),
        "Slide headings preserve the native fallback's h2 beneath the page h1",
    );
    assert.equal(views.native.hero[0].ctaAriaLabel, "Shop slide 1");
    assert.equal(views.native.hero[0].ctaLink, "/category/root");
    assert.equal(views.native.hero[0].overlayPosition, "Middle Center");
    assert.equal(views.native.hero[0].overlayAlignment, "center");
    assert.equal(views.native.card[0].showBackground, false);
    assert.equal(views.native.card[0].showBorder, false);
    assert.equal(views.native.card[0].loading, "lazy");
    assert.equal(views.native.card.at(-1).description, "First paragraph\n\nSecond paragraph");
    assert.equal(views.render(content, pending).includes("data-contentful-"), false);

    assert.ok(h.contextKeys.every((key) => key === "site-context"));
    assert.ok(h.requestContexts.every((actual) => actual === h.context));
});

test("commerce failures and missing provider data render section messages while editorial content remains", async () => {
    const content = mappedHomepage();
    const h = commerceHarness({ fetchProducts: () => Promise.reject(new Error("service failure")) }),
        views = viewHarness();
    const pending = h.loadContentfulHomeCommerce(content, h.context);
    await views.prepare(pending);
    assert.ok(Object.keys(pending).every(Boolean));
    const failedHtml = views.render(content, pending);
    assert.ok(failedHtml.includes("Products unavailable"));
    assert.ok(failedHtml.includes('data-categories="Popular categories"'));
    assert.ok(failedHtml.includes('data-hero="Slide 1"'));
    const withoutData = views.render(content, {});
    assert.ok(withoutData.includes("Products unavailable"));
    assert.ok(withoutData.includes("Categories unavailable"));
    assert.equal(withoutData.includes("service failure"), false);

    assert.ok(h.contextKeys.every((key) => key === "site-context"));
    assert.ok(h.requestContexts.every((actual) => actual === h.context));
});

test("homepage route waits for Contentful but returns request-owned commerce promises and published-only policy", async () => {
    const content = mappedHomepage();
    const never = new Promise(() => {}),
        pending = { section: never };
    let selected;
    const views = viewHarness();
    const route = load("src/extensions/contentful/routes/_app.contentful-home.tsx", {
        "react-router": { useLoaderData: () => resolvedData },
        "@/components/contentful-content": {
            default: ({ data, component }) => {
                const supplied = React.useContext(views.commerce.ContentfulHomeCommerceContext);
                assert.equal(supplied, pending);
                assert.equal(data, content);
                assert.equal(component.id, constants.CONTENTFUL_HOME_OWNER_ID);
                return React.createElement("main", null, "Contentful composition");
            },
        },
        "@/components/seo-meta": {
            SeoMeta: (props) => React.createElement("meta", { name: "description", content: props.description }),
        },
        "@/components/link": { Link: ({ to, children }) => React.createElement("a", { href: to }, children) },
        "@/extensions/contentful/lib/load-entry.server": {
            loadContentfulEntry: async (args) => {
                selected = args;
                return content;
            },
        },
        "@/extensions/contentful/lib/home-demo": constants,
        "@/extensions/contentful/lib/home-commerce.server": {
            loadContentfulHomeCommerce: (data, context) => {
                assert.equal(data, content);
                assert.equal(context, selected.context);
                return pending;
            },
        },
        "@/extensions/contentful/lib/home-commerce": views.commerce,
        "@/utils/canonical-url": { buildCanonicalUrl: (origin, pathname) => `${origin}${pathname}` },
    });
    const context = {};
    const resolvedData = await route.loader({
        context,
        request: new Request("https://store.test/MarketStreet/en-US/contentful-home?cfpreview=untrusted"),
    });
    assert.equal(selected.entryId, constants.CONTENTFUL_HOME_ENTRY_ID);
    assert.equal(selected.context, context);
    assert.equal(selected.request, undefined);
    assert.equal(
        resolvedData.commerce.section,
        never,
        "Do not await commerce promises before returning critical Contentful data",
    );
    assert.equal(resolvedData.pageUrl, "https://store.test/MarketStreet/en-US/contentful-home");
    assert.equal(resolvedData.ogImageUrl, "https://images.ctfassets.net/1.webp");
    assert.equal(route.headers()["Cache-Control"], "no-store");
    assert.equal(route.headers()["X-Robots-Tag"], "noindex, nofollow");
    assert.ok(renderToStaticMarkup(React.createElement(route.default)).includes("Contentful composition"));
    assert.ok(renderToStaticMarkup(React.createElement(route.ErrorBoundary)).includes('href="/"'));
});

test("unavailable Contentful root gives an uncached 503 and does not start commerce work", async () => {
    const route = load("src/extensions/contentful/routes/_app.contentful-home.tsx", {
        "react-router": {},
        "@/components/contentful-content": {},
        "@/components/seo-meta": {},
        "@/components/link": {},
        "@/extensions/contentful/lib/load-entry.server": { loadContentfulEntry: async () => null },
        "@/extensions/contentful/lib/home-demo": constants,
        "@/extensions/contentful/lib/home-commerce.server": {
            loadContentfulHomeCommerce: () => assert.fail("Commerce should not run without a page"),
        },
        "@/extensions/contentful/lib/home-commerce": {},
        "@/utils/canonical-url": {},
    });
    await assert.rejects(
        () => route.loader({ context: {}, request: new Request("https://store.test/contentful-home") }),
        (error) => error.status === 503 && error.headers.get("Cache-Control") === "no-store",
    );
});

test("streamed Await failures keep the homepage mounted and use each commerce section's errorElement", async () => {
    const content = mappedHomepage();
    const h = commerceHarness(),
        views = viewHarness({ awaitResult: ({ errorElement }) => errorElement });
    const pending = h.loadContentfulHomeCommerce(content, h.context);
    await views.prepare(pending);
    assert.ok(Object.keys(pending).every(Boolean));
    const html = views.render(content, pending);
    assert.ok(html.includes("Products unavailable"));
    assert.ok(html.includes("Categories unavailable"));
    assert.ok(html.includes('data-hero="Slide 1"'));
    assert.ok(html.includes('data-card="Women"'));
    assert.ok(html.includes('data-card="Style for Real Life"'));

    assert.ok(h.contextKeys.every((key) => key === "site-context"));
    assert.ok(h.requestContexts.every((actual) => actual === h.context));
});
