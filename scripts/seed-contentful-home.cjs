"use strict";

/**
 * Homepage demo schema and local content blueprint for npm run install:demo:home.
 * Reproduce the richer native route fallback, not sparse Page Designer imports or a
 * live catalog snapshot. Contentful stores editorial sections and query settings;
 * the storefront route later fetches Commerce data. Shared CLI/CMA behavior is in
 * contentful-demo.cjs. Importing this module has no network or write side effects.
 */

const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { DemoError, text, image, reference, link, runDemo, handleFailure } = require("./contentful-demo.cjs");

const PAGE_ID = "sfnext-demo-home";
const id = (suffix) => `${PAGE_ID}-${suffix}`;
const type = (suffix) => `sfnextDemoHome${suffix}`;
/**
 * Schemas paired with sfnextDemoHome* mappings. Typed references allow section composition;
 * image links supply native views, while IDs/limits configure runtime Commerce queries.
 * Body fields are plain Text, not Contentful Rich Text documents. Product limit validation
 * matches the route helper's 1-24 bound; runtime guards also cover edited/existing schemas.
 */
function models() {
    const model = (suffix, name, displayField, fields) => ({
        id: type(suffix),
        name: `SFNext demo home ${name}`,
        displayField,
        fields,
    });
    // This array defines initial editorial order. Only query settings/labels are seeded
    // for commerce sections; products, categories and prices never enter the plan.
    const sections = ["HeroCarousel", "Products", "Categories", "CardGrid", "Text"].map(type);
    return [
        model("HeroSlide", "hero slide", "title", [
            text("title", "Title", "Symbol", true),
            text("subtitle", "Subtitle", "Text"),
            image("image", "Image"),
            text("imageAlt", "Image alternative text"),
            text("ctaText", "Link label"),
            text("ctaLink", "Link destination"),
            text("ctaAriaLabel", "Accessible link label"),
            text("overlayPosition", "Overlay position"),
            text("overlayAlignment", "Overlay alignment"),
        ]),
        model("HeroCarousel", "hero carousel", "internalName", [
            text("internalName", "Internal name", "Symbol", true),
            text("autoPlay", "Autoplay", "Boolean"),
            {
                ...text("autoPlayInterval", "Autoplay interval (milliseconds)", "Integer"),
                validations: [{ range: { min: 1000, max: 60000 } }],
            },
            text("showNavigation", "Navigation arrows", "Boolean"),
            text("showDots", "Navigation dots", "Boolean"),
            reference("slides", "Slides", [type("HeroSlide")], true),
        ]),
        model("Products", "featured products", "title", [
            text("title", "Heading", "Symbol", true),
            text("categoryId", "Commerce category ID", "Symbol", true),
            { ...text("limit", "Product limit", "Integer", true), validations: [{ range: { min: 1, max: 24 } }] },
            text("shopAllUrl", "Shop all destination"),
            text("shopAllText", "Shop all label"),
            text("failureMessage", "Unavailable message"),
        ]),
        model("Categories", "popular categories", "title", [
            text("title", "Heading", "Symbol", true),
            text("subtitle", "Description", "Text"),
            text("parentId", "Commerce parent category ID", "Symbol", true),
            text("failureMessage", "Unavailable message"),
        ]),
        model("Card", "collection card", "title", [
            text("title", "Title", "Symbol", true),
            text("description", "Description", "Text"),
            image("image", "Image"),
            text("imageAlt", "Image alternative text"),
            text("buttonText", "Link label"),
            text("buttonLink", "Link destination"),
            text("buttonAriaLabel", "Accessible link label"),
        ]),
        model("CardGrid", "collection grid", "internalName", [
            text("internalName", "Internal name", "Symbol", true),
            reference("cards", "Cards", [type("Card")], true),
        ]),
        model("Text", "text section", "heading", [
            text("heading", "Heading", "Symbol", true),
            text("body", "Body", "Text", true),
        ]),
        model("", "page", "title", [
            text("title", "Page title", "Symbol", true),
            text("metaDescription", "SEO description", "Text"),
            image("socialImage", "Social image"),
            reference("sections", "Sections", sections, true),
        ]),
    ];
}

/**
 * Read locale copy and four local images into a deterministic, dependency-ordered plan.
 * Unlike About Us, do not inspect/reject the PD library: choosing the richer homepage
 * fallback is intentional. Fixed layout/CTA/autoplay values follow _app._index.tsx;
 * the initial product count is the shipped default 12, not a dynamically evaluated
 * consumer config override. Resulting Contentful settings remain editable by merchants.
 */
async function blueprint(storefront, locale) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(locale)) {
        throw new DemoError("Specify a valid --locale.");
    }
    const root = path.resolve(storefront);
    const source = JSON.parse(
        await fs.readFile(path.join(root, "src/locales", locale, "translations.json"), "utf8"),
    ).home;
    const read = (value) => {
        if (typeof value !== "string" || !value.trim()) {
            throw new DemoError("The storefront homepage translations are incomplete.");
        }
        return value;
    };
    const entry = (suffix, model, fields) => ({ id: id(suffix), model: type(model), fields });
    // Fingerprint each original image for collision checks; upload happens only in apply mode.
    const assets = await Promise.all(
        [1, 2, 3, 4].map(async (number) => {
            const imagePath = path.join(root, `public/images/hero-0${number}.webp`);
            const digest = createHash("sha256")
                .update(await fs.readFile(imagePath))
                .digest("hex");
            return {
                id: id(`image-${number}`),
                imagePath,
                title: `Default homepage image ${number}`,
                description: `SFNext home demo image sha256:${digest}`,
            };
        }),
    );
    const slides = [1, 2, 3, 4].map((number) => {
        const slide = source.hero[`slide${number}`];
        return entry(`slide-${number}`, "HeroSlide", {
            title: read(slide.title),
            subtitle: read(slide.subtitle),
            image: link(assets[number - 1].id, "Asset"),
            imageAlt: read(slide.imageAlt),
            ctaText: read(slide.ctaText),
            ctaAriaLabel: read(slide.ctaAriaLabel),
            ctaLink: "/category/root",
            overlayPosition: "Middle Center",
            overlayAlignment: "center",
        });
    });
    // Collection cards share hero images three/four instead of uploading duplicate media.
    const cards = ["women", "men"].map((key, index) => {
        const card = source.featuredContent[key];
        return entry(key, "Card", {
            title: read(card.title),
            description: read(card.description),
            image: link(assets[index + 2].id, "Asset"),
            imageAlt: read(card.imageAlt),
            buttonText: read(card.ctaText),
            buttonAriaLabel: read(card.ctaAriaLabel),
            buttonLink: `/category/${key === "women" ? "womens" : "mens"}`,
        });
    });
    const sections = [
        entry("heroes", "HeroCarousel", {
            internalName: "Homepage hero carousel",
            autoPlay: true,
            autoPlayInterval: 6000,
            showNavigation: true,
            showDots: true,
            slides: slides.map((item) => link(item.id)),
        }),
        entry("products", "Products", {
            title: read(source.featuredProducts.title),
            categoryId: "root",
            limit: 12,
            shopAllUrl: "/category/root",
            shopAllText: read(source.featuredProducts.shopAll),
            failureMessage: read(source.featuredProducts.loadFailed),
        }),
        entry("categories", "Categories", {
            title: read(source.categoryGrid.title),
            subtitle: read(source.categoryGrid.description),
            parentId: "root",
            failureMessage: read(source.categoryGrid.loadFailed),
        }),
        entry("collections", "CardGrid", {
            internalName: "Women and men collections",
            cards: cards.map((item) => link(item.id)),
        }),
        entry("story", "Text", {
            heading: read(source.featuredContent.styleForRealLife.title),
            body: read(source.featuredContent.styleForRealLife.description),
        }),
    ];
    return {
        locale,
        sourcePageId: "homepage-fallback",
        models: models(),
        assets,
        // Leaves precede their referencing containers, and the page is last. apply() relies
        // on this publication order; it does not topologically sort arbitrary entry graphs.
        entries: [
            ...slides,
            ...cards,
            ...sections,
            {
                id: PAGE_ID,
                model: type(""),
                fields: {
                    title: read(source.meta.title),
                    metaDescription: read(source.meta.description),
                    socialImage: link(assets[0].id, "Asset"),
                    sections: sections.map((item) => link(item.id)),
                },
            },
        ],
    };
}
if (require.main === module) {
    runDemo({ blueprint, command: "install:demo:home" }).catch(handleFailure);
}
module.exports = { blueprint, models, PAGE_ID };
