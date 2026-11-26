"use strict";

/**
 * Exercise source extraction, shared CMA provisioning and real mapped About Us rendering.
 * Consumer views/platform APIs are mocked; these tests cannot establish live Contentful
 * publication, deployed inspector navigation or the consumer Contact implementation.
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const {
    blueprint,
    apply,
    collectInputs,
    discovery,
    PAGE_ID,
    ASSET_ID,
} = require("../../scripts/seed-contentful-about-us.cjs");
const root = path.resolve(__dirname, "../..");
const overlay = path.join(root, "package/storefront-next");
const clone = (value) => JSON.parse(JSON.stringify(value));
async function fixture(t) {
    const directory = await fsp.mkdtemp(path.join(os.tmpdir(), "contentful-about-us-"));
    t.after(() => fsp.rm(directory, { recursive: true, force: true }));
    const source = {
        title: "About Us",
        breadcrumb: { home: "Home", aboutUs: "About Us" },
        section: Object.fromEntries(
            ["ourGoal", "ourVision", "ourValue", "ourMission", "ourTeam"].map((id) => [
                id,
                { title: id, content: `Copy for ${id}`, imageAlt: `Alt for ${id}`, cta: `Explore ${id}` },
            ]),
        ),
    };
    async function write(relative, body) {
        const file = path.join(directory, relative);
        await fsp.mkdir(path.dirname(file), { recursive: true });
        await fsp.writeFile(file, body);
    }
    await write("src/locales/en-US/translations.json", JSON.stringify({ aboutUs: source }));
    const library =
        "cartridges/app_storefrontnext_base/staticfiles/cartridge/impex/default/sites/SITEID/library/library.xml";
    await write(
        library,
        '<library><content content-id="about-us"><type>page.aboutUsPage</type><data>{}</data></content></library>',
    );
    await write("public/images/hero-02.webp", "local image bytes");
    return { directory, source, library: path.join(directory, library), plan: await blueprint(directory, "en-US") };
}

const { provider } = require("../helpers/contentful-cma.cjs");
const options = { spaceId: "space", environmentId: "main", token: "private-management-token" };
const remote = "/spaces/space/environments/release";

test("blueprint mirrors default fallback copy and order, uses three models/seven entries and does not model Contact", async (t) => {
    const { plan, source, library, directory } = await fixture(t);
    assert.equal(plan.models.length, 3);
    assert.equal(plan.entries.length, 7);
    assert.equal(plan.sourcePageId, "about-us");
    assert.equal(plan.entries[0].fields.title, source.section.ourGoal.title);
    assert.equal(plan.entries.at(-1).id, PAGE_ID);
    assert.deepEqual(
        plan.entries.at(-1).fields.headline.map((item) => item.sys.id),
        ["sfnext-demo-about-us-goal", "sfnext-demo-about-us-grid"],
    );
    assert.equal(plan.entries.find((item) => item.id.endsWith("team")).fields.buttonLink, "/");
    assert.equal(
        plan.models.some((model) => /contact/i.test(model.id)),
        false,
    );
    await fsp.writeFile(
        library,
        '<library><content content-id="aboutus"><type>page.aboutUsPage</type><content-links><content-link content-id="authored"/></content-links></content></library>',
    );
    await assert.rejects(() => blueprint(directory, "en-US"), /authored components/);
});

test("CMA setup pins aliases, verifies models/assets/entries, publishes dependencies first and repeats without writes", async (t) => {
    const { plan } = await fixture(t);
    const p = provider(),
        progress = [];
    const receipt = await apply(plan, options, {
        fetch: p.fetch,
        pause: async () => {},
        progress: (...event) => progress.push(event),
    });
    assert.equal(receipt.environmentId, "release");
    assert.equal(receipt.pageId, PAGE_ID);
    assert.equal(receipt.entries.length, 7);
    assert.equal(JSON.stringify({ receipt, progress }).includes("private-management-token"), false);
    assert.equal(
        p.calls.filter((call) => call.method !== "GET" && call.route.includes("/environments/main")).length,
        0,
    );
    const rootPublication = p.calls.findIndex((call) => call.route === `${remote}/entries/${PAGE_ID}/published`);
    const gridPublication = p.calls.findIndex(
        (call) => call.route === `${remote}/entries/sfnext-demo-about-us-grid/published`,
    );
    assert.ok(rootPublication > gridPublication);
    const before = p.calls.length;
    await apply(plan, options, { fetch: p.fetch, pause: async () => {} });
    assert.ok(p.calls.slice(before).every((call) => call.method === "GET"));
});

test("seeding refuses schema/content collisions before writes and reports safe HTTP errors", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    p.state.set(`${remote}/entries/${PAGE_ID}`, {
        sys: { contentType: { sys: { id: "other" } } },
        fields: { title: { "en-US": "Unrelated editorial work" } },
    });
    await assert.rejects(() => apply(plan, options, { fetch: p.fetch }), /Entry collision/);
    assert.ok(p.calls.every((call) => call.method === "GET"));
    const denied = provider();
    denied.fail({ route: `${remote}/content_types/sfnextDemoAboutUsCard`, method: "GET", status: 403 });
    await assert.rejects(
        () => apply(plan, options, { fetch: denied.fetch }),
        (error) => /HTTP 403/.test(error.message) && !error.message.includes("unsafe upstream"),
    );
    assert.ok(denied.calls.every((call) => call.method === "GET"));
});

test("interrupted creation resumes from verified drafts without overwriting existing objects", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    p.fail({ route: `${remote}/content_types/sfnextDemoAboutUsGrid`, method: "PUT", status: 500 });
    await assert.rejects(() => apply(plan, options, { fetch: p.fetch }), /HTTP 500/);
    assert.ok(p.state.has(`${remote}/content_types/sfnextDemoAboutUsCard`));
    p.fail(null);
    await apply(plan, options, { fetch: p.fetch, pause: async () => {} });
    assert.ok(p.state.get(`${remote}/entries/${PAGE_ID}`).sys.publishedVersion);
    assert.equal(
        p.calls.filter(
            (call) => call.route === `${remote}/content_types/sfnextDemoAboutUsCard` && call.method === "PUT",
        ).length,
        1,
    );
});

function load(relative, imports = {}) {
    const file = path.join(overlay, relative);
    const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            esModuleInterop: false,
            ignoreDeprecations: "6.0",
            jsx: ts.JsxEmit.ReactJSX,
            experimentalDecorators: true,
            target: ts.ScriptTarget.ES2022,
        },
    }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(compiled, {
        module,
        exports: module.exports,
        URL,
        Response,
        require(id) {
            if (id === "react-i18next") {
                return { useTranslation: () => ({ t: (key) => key }) };
            }
            if (id in imports) {
                return imports[id];
            }
            if (id === "react/jsx-runtime") {
                return require("react/jsx-runtime");
            }
            if (id.startsWith("@/lib/decorators/")) {
                return { Component: () => (value) => value, RegionDefinition: () => (value) => value };
            }
            throw new Error(`Unexpected import ${id}`);
        },
    });
    return module.exports;
}

test("actual mapper and registered views SSR the page tree around exactly one unchanged Contact view", async (t) => {
    const { plan } = await fixture(t);
    const mappings = load("src/extensions/contentful/lib/mappings.ts").parseMappings(
        fs.readFileSync(path.join(overlay, "src/extensions/contentful/config/model-mappings.json"), "utf8"),
    );
    const adapter = load("src/extensions/contentful/lib/props.ts");
    const tree = load("src/extensions/contentful/lib/component-tree.ts");
    const entries = new Map(
        plan.entries.map((entry) => [
            entry.id,
            { sys: { id: entry.id, contentType: { sys: { id: entry.model } } }, fields: entry.fields },
        ]),
    );
    const assets = new Map([
        [ASSET_ID, { sys: { id: ASSET_ID }, fields: { file: { url: "//images.ctfassets.net/demo.webp" } } }],
    ]);
    const data = adapter.adaptContentfulProps(entries.get(PAGE_ID), assets, mappings, entries);
    assert.equal(data.renderer, "Contentful.aboutUsPage");
    const component = tree.createContentfulComponentTree(data, "demo");
    const renderers = {};
    const Region = ({ component, regionId }) =>
        React.createElement(
            React.Fragment,
            null,
            ...(component.regions.find((region) => region.id === regionId)?.components || []).map((child) =>
                React.createElement(renderers[child.typeId], { ...child.data, component: child, key: child.id }),
            ),
        );
    const passthrough =
        (tag) =>
        ({ children }) =>
            React.createElement(tag, null, children);
    const breadcrumbs = Object.fromEntries(
        [
            "Breadcrumb",
            "BreadcrumbList",
            "BreadcrumbItem",
            "BreadcrumbLink",
            "BreadcrumbPage",
            "BreadcrumbSeparator",
        ].map((key) => [key, passthrough("span")]),
    );
    const page = load("src/components/contentful-about-us-page/index.tsx", {
        "@/components/region": { Region },
        "@/components/ui/breadcrumb": breadcrumbs,
        "@/components/contact": { default: () => React.createElement("form", { "data-original-contact": true }) },
        "@/components/link": { Link: ({ to, children }) => React.createElement("a", { href: to }, children) },
        "@/components/typography": { Typography: passthrough("h2") },
        "@/extensions/contentful/lib/content-preview": { useContentfulInspector: () => () => ({}) },
    }).default;
    const card = load("src/components/contentful-about-us-card/index.tsx", {
        "@/extensions/contentful/lib/content-preview": { useContentfulInspector: () => () => ({}) },
        "@/components/content-card": {
            default: (props) =>
                React.createElement(
                    "article",
                    { className: props.className },
                    React.createElement("h3", null, props.title),
                    React.createElement("p", null, props.description),
                    props.imageUrl && React.createElement("img", { src: props.imageUrl, alt: props.imageAlt }),
                    props.buttonText && React.createElement("a", { href: props.buttonLink }, props.buttonText),
                ),
        },
    }).default;
    renderers["Contentful.aboutUsCard"] = card;
    renderers["Contentful.aboutUsGrid"] = load("src/components/contentful-about-us-grid/index.tsx", {
        "@/extensions/contentful/lib/content-preview": { useContentfulInspector: () => () => ({}) },
        "@/components/region": { Region },
    }).default;
    const html = renderToStaticMarkup(React.createElement(page, { ...data.props, component }));
    assert.equal((html.match(/data-original-contact/g) || []).length, 1);
    assert.equal((html.match(/<article/g) || []).length, 5);
    assert.ok(html.includes("grid-cols-1 md:grid-cols-2 gap-6"));
    assert.ok(html.indexOf("ourVision") < html.indexOf("data-original-contact"));
    assert.ok(html.indexOf("data-original-contact") < html.indexOf("ourMission"));
    assert.ok(html.includes("//images.ctfassets.net/demo.webp"));
    assert.ok(html.includes("full-width md:flex-row"));
});

test("demo route loads a fixed entry server-side with canonical/SEO data and uses an explicit uncached failure", async () => {
    let called,
        result = {
            renderer: "Contentful.aboutUsPage",
            props: {
                title: "From Contentful",
                metaDescription: "CMS description",
                socialImageUrl: "//images.ctfassets.net/demo.webp",
            },
        };
    const route = load("src/extensions/contentful/routes/_app.contentful-about-us.tsx", {
        "react-router": { useLoaderData: () => loaderData },
        "@/extensions/contentful/lib/load-entry.server": {
            loadContentfulEntry: async (args) => {
                called = args;
                return result;
            },
        },
        "@/extensions/contentful/lib/about-us-demo": { CONTENTFUL_ABOUT_US_ENTRY_ID: PAGE_ID },
        "@/components/contentful-content": {
            default: ({ data }) => React.createElement("section", null, data.props.title),
        },
        "@/components/seo-meta": { SeoMeta: () => null },
        "@/components/link": { Link: () => null },
        "@/utils/canonical-url": { buildCanonicalUrl: (origin, pathname) => origin + pathname },
    });
    assert.equal(load("src/extensions/contentful/lib/about-us-demo.ts").CONTENTFUL_ABOUT_US_ENTRY_ID, PAGE_ID);
    const context = {};
    const loaderData = await route.loader({
        context,
        request: new Request("https://store.test/site/en-US/contentful-about-us?tracking=1"),
    });
    assert.equal(called.context, context);
    assert.equal(called.entryId, PAGE_ID);
    assert.equal(called.request, undefined, "Demo must stay on published Delivery content");
    assert.equal(loaderData.ogImageUrl, "https://images.ctfassets.net/demo.webp");
    assert.equal(loaderData.pageUrl, "https://store.test/site/en-US/contentful-about-us");
    assert.ok(renderToStaticMarkup(React.createElement(route.default)).includes("From Contentful"));
    assert.equal(route.headers()["Cache-Control"], "no-store");
    result = null;
    await assert.rejects(
        () => route.loader({ context, request: new Request("https://store.test/contentful-about-us") }),
        (error) => error.status === 503 && error.headers.get("Cache-Control") === "no-store",
    );
});

test("schema collisions and locale mismatches cannot perform any writes", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    p.state.set(`${remote}/content_types/sfnextDemoAboutUsCard`, {
        ...clone(plan.models[0]),
        displayField: "description",
        sys: { version: 1 },
    });
    await assert.rejects(() => apply(plan, options, { fetch: p.fetch }), /Content type collision/);
    assert.ok(p.calls.every((call) => call.method === "GET"));
    const wrongLocale = provider();
    await assert.rejects(
        () => apply({ ...plan, locale: "fr-FR" }, options, { fetch: wrongLocale.fetch }),
        /match the Contentful default locale/,
    );
    assert.ok(wrongLocale.calls.every((call) => call.method === "GET"));
});

test("CLI prompts for missing apply identifiers, retries blanks and preserves explicit inputs", async () => {
    const prompts = [];
    const announcements = [];
    const answers = ["  ", "99", " 1 ", " 1 "];
    const routes = [];
    const list = async (route) => {
        routes.push(route);
        if (route === "/spaces") {
            return [{ sys: { id: "space" }, name: "Demo" }];
        }
        if (route.endsWith("/environments")) {
            return [{ sys: { id: "physical" }, name: "main" }];
        }
        if (route.endsWith("/environment_aliases")) {
            return [{ sys: { id: "alias" } }];
        }
        if (route.endsWith("/locales")) {
            return [
                { code: "en-US", name: "English", default: true },
                { code: "fr-FR", name: "French", default: false },
            ];
        }
        throw new Error(`Unexpected route ${route}`);
    };
    const values = await collectInputs(
        { apply: true, storefront: "/storefront" },
        {
            interactive: true,
            list,
            announce: (message) => announcements.push(message),
            ask: async (question) => {
                prompts.push(question);
                return answers.shift();
            },
        },
    );
    assert.equal(values["space-id"], "space");
    assert.equal(values["environment-id"], "alias");
    assert.equal(values.locale, "en-US");
    assert.equal(prompts.length, 4);
    assert.match(prompts[0], /Space:.*\n.*Demo \(space\)/);
    assert.match(prompts[3], /main \(physical\) — Environment/);
    assert.match(prompts[3], /alias — Alias/);
    assert.equal(announcements.length, 1);
    assert.match(announcements[0], /Using locale: English \(en-US\).*Default locale/);
    assert.deepEqual(routes, [
        "/spaces",
        "/spaces/space/environments",
        "/spaces/space/environment_aliases",
        "/spaces/space/environments/alias/locales",
    ]);
    const supplied = { apply: true, "space-id": "space", "environment-id": "master", locale: "en-US" };
    assert.deepEqual(await collectInputs(supplied, { interactive: false }), supplied);
});

test("CLI local planning asks only for locale; noninteractive and cancelled inputs stop", async () => {
    const questions = [];
    const values = await collectInputs(
        {},
        {
            interactive: true,
            ask: async (question) => {
                questions.push(question);
                return "en-US";
            },
        },
    );
    assert.deepEqual(values, { locale: "en-US" });
    assert.match(questions[0], /Storefront locale/);
    await assert.rejects(collectInputs({ apply: true }, { interactive: false }), /--space-id.*interactive terminal/);
    await assert.rejects(collectInputs({}, { interactive: false }), /--locale/);
    await assert.rejects(
        collectInputs({}, { interactive: true, ask: async () => undefined }),
        /cancelled before provisioning/,
    );
});

test("seeding resumes after an accepted process request without recreating resources", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    const interruptedFetch = async (url, args) => {
        const response = await p.fetch(url, args);
        if (new URL(url).pathname.endsWith("/process")) {
            throw new Error("Interrupted after processing was accepted");
        }
        return response;
    };
    await assert.rejects(() => apply(plan, options, { fetch: interruptedFetch }), /inspect stable IDs/);
    assert.ok(p.state.get(`${remote}/assets/${ASSET_ID}`).fields.file["en-US"].url);
    assert.equal(p.state.get(`${remote}/assets/${ASSET_ID}`).sys.publishedVersion, undefined);
    await apply(plan, options, { fetch: p.fetch, pause: async () => {} });
    assert.ok(p.state.get(`${remote}/entries/${PAGE_ID}`).sys.publishedVersion);
    assert.equal(p.calls.filter((call) => call.route.endsWith("/uploads")).length, 1);
    assert.equal(
        p.calls.filter((call) => call.method === "PUT" && call.route === `${remote}/assets/${ASSET_ID}`).length,
        1,
    );
    assert.equal(p.calls.filter((call) => call.route.endsWith("/process")).length, 1);
});

for (const [caseName, status, body] of [
    ["invalid JSON", 200, "not json"],
    ["empty JSON", 204, null],
]) {
    test(`JSON resource responses remain strict even though processing accepts an empty response: ${caseName}`, async (t) => {
        const { plan } = await fixture(t);
        {
            await assert.rejects(
                () =>
                    apply(plan, options, {
                        fetch: async () => new Response(body, { status }),
                    }),
                /Invalid JSON for GET/,
            );
        }
    });
}

for (const [caseName, [viewName, prop, fieldId]] of [
    ['["card", "title", "headline"]', ["card", "title", "headline"]],
    ['["grid", "internalName", "editorLabel"]', ["grid", "internalName", "editorLabel"]],
]) {
    test(`About Us card and grid inspector tags use their own mapped entries and disappear outside preview: ${caseName}`, () => {
        const preview = load("src/extensions/contentful/lib/content-preview.tsx", { react: React });
        const card = load("src/components/contentful-about-us-card/index.tsx", {
            "@/extensions/contentful/lib/content-preview": preview,
            "@/components/content-card": {
                default: ({ title, ...props }) => React.createElement("article", props, title),
            },
        }).default;
        const grid = load("src/components/contentful-about-us-grid/index.tsx", {
            "@/extensions/contentful/lib/content-preview": preview,
            "@/components/region": { Region: () => React.createElement("span", null, "card region") },
        }).default;
        const view = { card, grid }[viewName];
        const tagField = ({ entryId, fieldId, locale }) => ({
            "data-contentful-entry-id": entryId,
            "data-contentful-field-id": fieldId,
            "data-contentful-locale": locale,
        });
        const source = (entryId, prop, fieldId) => ({ entryId, fields: { [prop]: { entryId, fieldId } } });
        {
            const component = { id: "occurrence", contentfulSource: source("child-entry", prop, fieldId) };
            const render = (enabled) =>
                renderToStaticMarkup(
                    React.createElement(
                        preview.ContentPreviewContext.Provider,
                        { value: { enabled, locale: "fr-FR", tagField } },
                        React.createElement(
                            preview.ContentfulSourceContext.Provider,
                            { value: source("parent-entry", prop, "wrong-field") },
                            React.createElement(view, { component, title: "Demo" }),
                        ),
                    ),
                );
            const inspected = render(true);
            assert.ok(inspected.includes('data-contentful-entry-id="child-entry"'));
            assert.ok(inspected.includes(`data-contentful-field-id="${fieldId}"`));
            assert.ok(inspected.includes('data-contentful-locale="fr-FR"'));
            assert.equal(inspected.includes("parent-entry"), false);
            assert.equal(inspected.includes("contentfulSource"), false);
            assert.equal(render(false).includes("data-contentful-"), false);
        }
    });
}

test("CMA discovery paginates GETs through the private shared transport and sanitizes failures", async () => {
    const requests = [];
    const requestOptions = [];
    const list = discovery(
        { token: "secret", host: "api.eu.contentful.com" },
        {
            fetch: async (url, args) => {
                requests.push(url);
                requestOptions.push({ method: args.method, authorization: args.headers.Authorization });
                const skip = Number(new URL(url).searchParams.get("skip"));
                return Response.json({ total: 2, items: [{ sys: { id: skip ? "second" : "first" } }] });
            },
        },
    );
    assert.deepEqual(
        (await list("/spaces")).map((item) => item.sys.id),
        ["first", "second"],
    );
    assert.equal(requests.length, 2);
    assert.deepEqual(requestOptions, Array(2).fill({ method: "GET", authorization: "Bearer secret" }));
    assert.ok(requests[1].includes("api.eu.contentful.com/spaces?limit=100&skip=1"));
    const incomplete = discovery({ token: "secret" }, { fetch: async () => Response.json({ total: 1, items: [] }) });
    await assert.rejects(() => incomplete("/spaces"), /Incomplete Contentful collection/);
    const missingToken = discovery({});
    await assert.rejects(() => missingToken("/spaces"), /CONTENTFUL_CMA_TOKEN/);
});

for (const [caseName, status] of [
    ["401", 401],
    ["403", 403],
    ["429", 429],
]) {
    test(`CMA discovery paginates GETs through the private shared transport and sanitizes failures: ${caseName}`, async () => {
        const requests = [];
        const requestOptions = [];
        const list = discovery(
            { token: "secret", host: "api.eu.contentful.com" },
            {
                fetch: async (url, args) => {
                    requests.push(url);
                    requestOptions.push({ method: args.method, authorization: args.headers.Authorization });
                    const skip = Number(new URL(url).searchParams.get("skip"));
                    return Response.json({ total: 2, items: [{ sys: { id: skip ? "second" : "first" } }] });
                },
            },
        );
        assert.deepEqual(
            (await list("/spaces")).map((item) => item.sys.id),
            ["first", "second"],
        );
        assert.equal(requests.length, 2);
        assert.deepEqual(requestOptions, Array(2).fill({ method: "GET", authorization: "Bearer secret" }));
        assert.ok(requests[1].includes("api.eu.contentful.com/spaces?limit=100&skip=1"));
        {
            const denied = discovery(
                { token: "secret" },
                { fetch: async () => new Response("private upstream body", { status }) },
            );
            await assert.rejects(
                () => denied("/spaces"),
                (error) => error.message.includes(`HTTP ${status}`) && !error.message.includes("private upstream"),
            );
        }
    });
}

test("interactive discovery handles empty lists and cancellation before any provisioning", async () => {
    const prompts = [];
    await assert.rejects(
        () =>
            collectInputs(
                { apply: true },
                {
                    interactive: true,
                    list: async () => [],
                    ask: async (...args) => {
                        prompts.push(args);
                        return undefined;
                    },
                },
            ),
        /No selectable space/,
    );
    assert.deepEqual(prompts, []);
    await assert.rejects(
        () =>
            collectInputs(
                { apply: true },
                {
                    interactive: true,
                    list: async () => [{ sys: { id: "space" }, name: "Demo" }],
                    ask: async () => undefined,
                },
            ),
        /cancelled before provisioning/,
    );
});

for (const [caseName, locales] of [
    ['[{ code: "en-US", name: "English", default: true }]', [{ code: "en-US", name: "English", default: true }]],
    [
        '[ { code: "en-US", name: "English", default: true }, { code: "fr-FR", name: "French", default: false }, ]',
        [
            { code: "en-US", name: "English", default: true },
            { code: "fr-FR", name: "French", default: false },
        ],
    ],
]) {
    test(`a single eligible locale is selected without a prompt, including an environment with only one locale: ${caseName}`, async () => {
        {
            const routes = [];
            const prompts = [];
            const result = await collectInputs(
                { apply: true, "space-id": "space", "environment-id": "env" },
                {
                    interactive: true,
                    list: async (route) => {
                        routes.push(route);
                        return locales;
                    },
                    ask: async (...args) => {
                        prompts.push(args);
                        return undefined;
                    },
                },
            );
            assert.equal(result.locale, "en-US");
            assert.deepEqual(routes, ["/spaces/space/environments/env/locales"]);
            assert.deepEqual(prompts, []);
        }
    });
}

test("blueprint validates locale, page uniqueness and required copy while retaining optional fallbacks", async (t) => {
    const { directory, library, source } = await fixture(t);
    await assert.rejects(() => blueprint(directory, "../outside"), /valid --locale/);
    await fsp.writeFile(
        library,
        '<library><content content-id="about-us"><type>page.aboutUsPage</type></content></library>',
    );
    const translation = path.join(directory, "src/locales/en-US/translations.json");
    for (const section of Object.values(source.section)) {
        delete section.imageAlt;
        delete section.cta;
    }
    source.meta = { description: "Custom metadata" };
    await fsp.writeFile(translation, JSON.stringify({ aboutUs: source }));
    const plan = await blueprint(directory, "en-US");
    assert.equal(plan.entries[1].fields.imageAlt, "Our vision");
    assert.equal(plan.entries[3].fields.buttonText, "Explore");
    assert.equal(plan.entries.at(-1).fields.metaDescription, "Custom metadata");
});

for (const [caseName, xml] of [
    ['"<library/>"', "<library/>"],
    [
        '"<library><content><type>other</type></content></library>"',
        "<library><content><type>other</type></content></library>",
    ],
    [
        '"<library><content><type>page.aboutUsPage</type></content><content><type>page.aboutUsPage</type></content></library>"',
        "<library><content><type>page.aboutUsPage</type></content><content><type>page.aboutUsPage</type></content></library>",
    ],
]) {
    test(`blueprint validates locale, page uniqueness and required copy while retaining optional fallbacks: ${caseName}`, async (t) => {
        const { directory, library } = await fixture(t);
        await assert.rejects(() => blueprint(directory, "../outside"), /valid --locale/);
        {
            await fsp.writeFile(library, xml);
            await assert.rejects(() => blueprint(directory, "en-US"), /one default About Us page/);
        }
    });
}

for (const [caseName, value] of [
    ["undefined", undefined],
    ['" "', " "],
]) {
    test(`blueprint validates locale, page uniqueness and required copy while retaining optional fallbacks: ${caseName}`, async (t) => {
        const { directory, library, source } = await fixture(t);
        await assert.rejects(() => blueprint(directory, "../outside"), /valid --locale/);
        await fsp.writeFile(
            library,
            '<library><content content-id="about-us"><type>page.aboutUsPage</type></content></library>',
        );
        const translation = path.join(directory, "src/locales/en-US/translations.json");
        {
            const incomplete = clone(source);
            incomplete.section.ourGoal.title = value;
            await fsp.writeFile(translation, JSON.stringify({ aboutUs: incomplete }));
            await assert.rejects(() => blueprint(directory, "en-US"), /translations are incomplete/);
        }
    });
}

for (const [caseName, spaceId] of [
    ["undefined", undefined],
    ['"bad/id"', "bad/id"],
]) {
    test(`provisioning rejects invalid targets and malformed environment and discovery responses before writing: ${caseName}`, async (t) => {
        const { plan } = await fixture(t);
        {
            await assert.rejects(() => apply(plan, { ...options, spaceId }), /target --space-id/);
        }
    });
}

for (const [name, response] of [
    ["missing environment", () => new Response(null, { status: 404 })],
    ["empty environment", () => Response.json({})],
    ["environment without ID", () => Response.json({ sys: {} })],
]) {
    test(`provisioning rejects ${name} before writing`, async (t) => {
        const { plan } = await fixture(t);
        await assert.rejects(() => apply(plan, options, { fetch: async () => response() }), /environment/);
    });
}
for (const [name, response] of [
    ["missing collection", () => new Response(null, { status: 404 })],
    ["object items", () => Response.json({ items: {}, total: 0 })],
    ["negative total", () => Response.json({ items: [], total: -1 })],
    ["fractional total", () => Response.json({ items: [], total: 0.5 })],
]) {
    test(`discovery rejects ${name}`, async () => {
        await assert.rejects(
            () => discovery(options, { fetch: async () => response() })("/spaces"),
            /Invalid Contentful collection/,
        );
    });
}

for (const [caseName, host] of [
    ['"user:password@example.com"', "user:password@example.com"],
    ['"example.com/path"', "example.com/path"],
    ['"example.com?query"', "example.com?query"],
    ['"example.com#hash"', "example.com#hash"],
]) {
    test(`provisioning rejects invalid targets and malformed environment and discovery responses before writing: ${caseName}`, async (t) => {
        const { plan } = await fixture(t);
        {
            await assert.rejects(() => apply(plan, { ...options, host }), /API hosts must be hostnames/);
        }
    });
}

test("model readback verifies existence, publication and normalized schema defaults", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    plan.models[0].fields.push({ id: "tags", name: "Tags", type: "Array", items: { type: "Symbol" } });
    await apply(plan, options, { fetch: p.fetch });
    const fields = plan.models.flatMap((model) => p.state.get(`${remote}/content_types/${model.id}`).fields);
    fields
        .filter((field) => field.validations?.length === 0)
        .forEach((field) => {
            delete field.validations;
        });
    fields
        .filter((field) => field.items?.validations?.length === 0)
        .forEach((field) => {
            delete field.items.validations;
        });
    await apply(plan, options, { fetch: p.fetch });
    assert.ok(p.calls.length);
});

for (const [caseName, corrupt] of [
    ["missing", async () => new Response(null, { status: 404 })],
    [
        "draft",
        async (response) => {
            const body = await response.json();
            delete body.sys.publishedVersion;
            return Response.json(body);
        },
    ],
    [
        "changed",
        async (response) => {
            const body = await response.json();
            body.name = "Changed externally";
            return Response.json(body);
        },
    ],
]) {
    test(`model readback verifies existence, publication and normalized schema defaults: ${caseName}`, async (t) => {
        const { plan } = await fixture(t);
        {
            const p = provider();
            const route = `${remote}/content_types/${plan.models[0].id}`;
            const fetch = async (url, args) => {
                const response = await p.fetch(url, args);
                if (
                    args.method === "GET" &&
                    new URL(url).pathname === route &&
                    p.calls.some((call) => call.route === `${route}/published`)
                ) {
                    return corrupt(response);
                }
                return response;
            };
            await assert.rejects(() => apply(plan, options, { fetch }), /Model readback failed/);
        }
    });
}

test("asset processing waits, bounds retries and verifies published readback", async (t) => {
    const { plan } = await fixture(t);
    const route = `${remote}/assets/${ASSET_ID}`;
    const p = provider();
    let reads = 0;
    const fetch = async (url, args) => {
        const response = await p.fetch(url, args);
        if (args.method === "GET" && new URL(url).pathname === route && response.ok && ++reads === 1) {
            const body = await response.json();
            delete body.fields.file["en-US"].url;
            return Response.json(body);
        }
        return response;
    };
    await apply(plan, options, { fetch });
    assert.ok(reads >= 2);
});

test("asset processing stops after twenty waits when files never finish processing", async (t) => {
    const { plan } = await fixture(t);
    const p = provider();
    const route = `${remote}/assets/${ASSET_ID}`;
    let pauses = 0;
    const fetch = async (url, args) => {
        const response = await p.fetch(url, args);
        if (args.method === "GET" && new URL(url).pathname === route && response.ok) {
            const body = await response.json();
            delete body.fields.file;
            return Response.json(body);
        }
        return response;
    };
    await assert.rejects(
        () =>
            apply(plan, options, {
                fetch,
                pause: async () => {
                    pauses++;
                },
            }),
        /still processing/,
    );
    assert.equal(pauses, 20);
});
for (const [name, corrupt] of [
    ["missing", async () => new Response(null, { status: 404 })],
    [
        "draft",
        async (response) => {
            const body = await response.json();
            delete body.sys.publishedVersion;
            return Response.json(body);
        },
    ],
]) {
    test(`asset readback rejects a ${name} published asset without processing waits`, async (t) => {
        const { plan } = await fixture(t);
        const p = provider();
        const route = `${remote}/assets/${ASSET_ID}`;
        let pauses = 0;
        const fetch = async (url, args) => {
            const response = await p.fetch(url, args);
            if (
                args.method === "GET" &&
                new URL(url).pathname === route &&
                response.ok &&
                p.calls.some((call) => call.route === `${route}/published`)
            ) {
                return corrupt(response);
            }
            return response;
        };
        await assert.rejects(
            () =>
                apply(plan, options, {
                    fetch,
                    pause: async () => {
                        pauses++;
                    },
                }),
            /Published asset readback/,
        );
        assert.equal(pauses, 0);
    });
}

for (const [caseName, corrupt] of [
    ["missing", async () => new Response(null, { status: 404 })],
    [
        "draft",
        async (response) => {
            const body = await response.json();
            delete body.sys.publishedVersion;
            return Response.json(body);
        },
    ],
    [
        "changed",
        async (response) => {
            const body = await response.json();
            body.fields.title = { "en-US": "Changed externally" };
            return Response.json(body);
        },
    ],
]) {
    test(`entry readback checks existence, publication and exact field values: ${caseName}`, async (t) => {
        const { plan } = await fixture(t);
        {
            const p = provider();
            const route = `${remote}/entries/${plan.entries[0].id}`;
            const fetch = async (url, args) => {
                const response = await p.fetch(url, args);
                if (
                    args.method === "GET" &&
                    new URL(url).pathname === route &&
                    p.calls.some((call) => call.route === `${route}/published`)
                ) {
                    return corrupt(response);
                }
                return response;
            };
            await assert.rejects(() => apply(plan, options, { fetch }), /Entry readback failed/);
        }
    });
}
