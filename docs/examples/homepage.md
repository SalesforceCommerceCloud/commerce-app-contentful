# Homepage Demonstration

[Demo setup](../contentful-demos.md#contentful-models) · [Overlay](../storefront-next.md)

## Install and Configure

Complete the [shared requirements and provisioning steps](../contentful-demos.md#installation),
using `npm run install:demo:home -- --storefront /path/to/storefront --apply`.
Publish the root entry `sfnext-demo-home` and its references, then open
`/contentful-home` with your normal site and locale prefix.

## Homepage

This demo reproduces the storefront's default homepage fallback rather than any
authored Page Designer homepage content.

The initial order is a four-slide hero carousel, featured products, popular
categories, Women and Men collection cards, and centered “Style for Real Life” text.
Hero autoplay, arrows, dots, accessible labels, and destinations follow the source
fallback. Images `hero-01.webp` through `hero-04.webp` become assets
`sfnext-demo-home-image-1` through `sfnext-demo-home-image-4`; images three and four
also supply the collection cards.

| Content type                 | Renderer                      | Purpose                                                                          |
| ---------------------------- | ----------------------------- | -------------------------------------------------------------------------------- |
| `sfnextDemoHome`             | `Contentful.homePage`         | Metadata and ordered `sections` references.                                      |
| `sfnextDemoHomeHeroCarousel` | `Contentful.homeHeroCarousel` | Ordered slides, autoplay, interval, arrows, and dots.                            |
| `sfnextDemoHomeHeroSlide`    | `Contentful.homeHeroSlide`    | Image, title, subtitle, CTA, and overlay alignment.                              |
| `sfnextDemoHomeProducts`     | `Contentful.homeProducts`     | Heading, category ID, product limit, shop-all link, and unavailable message.     |
| `sfnextDemoHomeCategories`   | `Contentful.homeCategories`   | Heading, description, parent category ID, and unavailable message.               |
| `sfnextDemoHomeCardGrid`     | `Contentful.homeCardGrid`     | Ordered collection cards.                                                        |
| `sfnextDemoHomeCard`         | `Contentful.homeCard`         | Image, copy, link, and accessible label.                                         |
| `sfnextDemoHomeText`         | `Contentful.homeText`         | Plain-text heading and body; no HTML, Markdown, or Rich Text document rendering. |

Edit the root's `sections`, carousel's `slides`, and grid's `cards` references to
change composition. Changes within configured models require publication.
Introducing new models or renderers also requires compatible mappings and deployed code.

Products and categories come from Commerce APIs, not Contentful snapshots. The
initial product section requests up to twelve products from category `root`; the
category section requests children of `root`. Edit their headings, category IDs,
and product limit in Contentful. The corresponding catalog data must exist on the site.

Commerce sections load independently, so a failed query shows a section-local
unavailable message while editorial content remains visible. Product limits are
1–24, with at most twelve commerce sections initiating queries per page. The demo
reuses the storefront's native hero, card, product, and category views.
