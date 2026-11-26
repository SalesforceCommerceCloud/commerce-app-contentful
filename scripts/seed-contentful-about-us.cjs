"use strict";

/**
 * About Us demo schema and local content blueprint for npm run install:demo:about-us.
 * Source copy comes from the selected storefront locale and hero-02.webp; the existing
 * Contact stays code-owned. Shared CLI/CMA behavior lives in contentful-demo.cjs.
 * Importing this file does not query Contentful or write anything.
 */

const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { XMLParser } = require("fast-xml-parser");

const PAGE_ID = "sfnext-demo-about-us";
const ASSET_ID = "sfnext-demo-about-us-image";
const CARD_MODEL_ID = "sfnextDemoAboutUsCard";
const GRID_MODEL_ID = "sfnextDemoAboutUsGrid";
const {
    DemoError,
    link,
    text,
    reference,
    image,
    apply,
    collectInputs,
    discovery,
    runDemo,
    handleFailure,
} = require("./contentful-demo.cjs");
/** Localized schemas paired with the shipped sfnextDemoAboutUs* mappings; CSS stays in renderer presets. */
function models() {
    return [
        {
            id: CARD_MODEL_ID,
            name: "SFNext demo About Us card",
            displayField: "title",
            fields: [
                text("title", "Title", "Symbol", true),
                text("description", "Body", "Text", true),
                image("image", "Image"),
                text("imageAlt", "Alternative text"),
                text("buttonText", "Link label"),
                text("buttonLink", "Link destination"),
                {
                    ...text("variant", "Presentation", "Symbol", true),
                    validations: [{ in: ["default", "fullWidth", "mission", "team"] }],
                },
            ],
        },
        {
            id: GRID_MODEL_ID,
            name: "SFNext demo About Us grid",
            displayField: "internalName",
            fields: [
                text("internalName", "Internal name", "Symbol", true),
                reference("left", "Left card", [CARD_MODEL_ID]),
                reference("right", "Right card", [CARD_MODEL_ID]),
            ],
        },
        {
            id: "sfnextDemoAboutUs",
            name: "SFNext demo About Us page",
            displayField: "title",
            fields: [
                text("title", "Page title", "Symbol", true),
                text("homeLabel", "Home breadcrumb", "Symbol", true),
                text("breadcrumbLabel", "Current breadcrumb", "Symbol", true),
                text("metaDescription", "SEO description", "Text", true),
                image("socialImage", "Social image"),
                reference("headline", "Before contact", [CARD_MODEL_ID, GRID_MODEL_ID], true),
                reference("additionalinformation", "After contact", [CARD_MODEL_ID], true),
            ],
        },
    ];
}

/**
 * Build a network-free plan for the shipped empty-region fallback, not a remote PD export.
 * The library names its empty page about-us while the native route requests aboutus;
 * both a missing page and empty regions select the fallback. Authored import components
 * invalidate that assumption, so reject them rather than silently dropping their content.
 * Entries are returned children-first with the root last for shared apply() publication.
 */
async function blueprint(storefront, locale) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(locale)) {
        throw new DemoError("Specify a valid --locale.");
    }
    const root = path.resolve(storefront);
    const source = JSON.parse(
        await fs.readFile(path.join(root, "src/locales", locale, "translations.json"), "utf8"),
    ).aboutUs;
    const library = new XMLParser({ ignoreAttributes: false }).parse(
        await fs.readFile(
            path.join(
                root,
                "cartridges/app_storefrontnext_base/staticfiles/cartridge/impex/default/sites/SITEID/library/library.xml",
            ),
            "utf8",
        ),
    );
    const pages = [].concat(library.library.content || []).filter((item) => item.type === "page.aboutUsPage");
    if (pages.some((item) => item["content-links"]?.["content-link"])) {
        throw new DemoError(
            "The default About Us import contains authored components. Inventory them before seeding this fallback demo.",
        );
    }
    if (pages.length !== 1) {
        throw new DemoError("Expected one default About Us page in the storefront library import.");
    }
    const read = (value) => {
        if (typeof value !== "string" || !value.trim()) {
            throw new DemoError("The storefront About Us translations are incomplete.");
        }
        return value;
    };
    // Retain the native fallback's five presets and references around the unchanged Contact.
    const cards = [
        ["goal", "ourGoal", "fullWidth"],
        ["vision", "ourVision", "default"],
        ["values", "ourValue", "default"],
        ["mission", "ourMission", "mission"],
        ["team", "ourTeam", "team"],
    ].map(([id, key, variant]) => ({
        id: `sfnext-demo-about-us-${id}`,
        model: "sfnextDemoAboutUsCard",
        fields: {
            title: read(source.section[key].title),
            description: read(source.section[key].content),
            variant,
            ...(["vision", "values", "team"].includes(id)
                ? {
                      image: link(ASSET_ID, "Asset"),
                      imageAlt:
                          source.section[key].imageAlt ||
                          { vision: "Our vision", values: "Our values", team: "Our team" }[id],
                  }
                : {}),
            ...(["mission", "team"].includes(id)
                ? { buttonText: source.section[key].cta || "Explore", buttonLink: "/" }
                : {}),
        },
    }));
    // Reuse one stable image across cards/social metadata. Its digest is stored as asset
    // provenance for collision detection; it is not mapped to shopper alternative text.
    const imagePath = path.join(root, "public/images/hero-02.webp");
    const bytes = await fs.readFile(imagePath);
    const digest = createHash("sha256").update(bytes).digest("hex");
    return {
        locale,
        sourcePageId: pages[0]["@_content-id"],
        models: models(),
        assets: [
            {
                id: ASSET_ID,
                imagePath,
                title: "Default About Us image",
                description: `SFNext About Us demo image sha256:${digest}`,
            },
        ],
        // Publish cards before the grid, then the page that references both.
        entries: [
            ...cards,
            {
                id: "sfnext-demo-about-us-grid",
                model: "sfnextDemoAboutUsGrid",
                fields: {
                    internalName: "Vision and values",
                    left: link(cards[1].id),
                    right: link(cards[2].id),
                },
            },
            {
                id: PAGE_ID,
                model: "sfnextDemoAboutUs",
                fields: {
                    title: read(source.title),
                    homeLabel: read(source.breadcrumb.home),
                    breadcrumbLabel: read(source.breadcrumb.aboutUs),
                    metaDescription:
                        source.meta?.description ||
                        "Learn more about our story, mission, and the team behind the store.",
                    socialImage: link(ASSET_ID, "Asset"),
                    headline: [link(cards[0].id), link("sfnext-demo-about-us-grid")],
                    additionalinformation: [link(cards[3].id), link(cards[4].id)],
                },
            },
        ],
    };
}
if (require.main === module) {
    runDemo({ blueprint, command: "install:demo:about-us" }).catch(handleFailure);
}
module.exports = { blueprint, models, apply, collectInputs, discovery, PAGE_ID, ASSET_ID, DemoError };
