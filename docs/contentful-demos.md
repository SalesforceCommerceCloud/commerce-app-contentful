# Contentful storefront demonstrations

[Quick start](../README.md) · [Mappings](model-mappings.md) · [Whole-page integration](contentful-pages.md)

Both demonstrations render Contentful content inside the existing SFNext storefront
shell. They are separate routes; the ordinary homepage and About Us route are
unchanged. Installing the CAP supplies the code and starter mappings, but does not
create Contentful models, entries or assets.

| Demo                  | Route                  | Provisioning command    | Models / entries / images | Root entry             |
| --------------------- | ---------------------- | ----------------------- | ------------------------- | ---------------------- |
| [About Us](#about-us) | `/contentful-about-us` | `install:demo:about-us` | 3 / 7 / 1                 | `sfnext-demo-about-us` |
| [Homepage](#homepage) | `/contentful-home`     | `install:demo:home`     | 8 / 12 / 4                | `sfnext-demo-home`     |

## Requirements

Complete the [CAP installation](../README.md#install) and
[Business Manager connection setup](configuration.md#business-manager-connection), configure the associated MRT Delivery token,
and register the image CSP contributor. Both demos reuse native storefront views;
review [SFNext compatibility](development.md#sfnext-compatibility) before building
the overlay, including when a demo route will be unused. Customized
views may require adapting the supplied imports and props.

Provisioning runs from this CAP source repository and reads the target storefront's
`src/locales/LOCALE/translations.json` and images under `public/images/`.
The models use localized fields; the seeders currently require the Contentful
environment's **default locale** and a matching storefront translation file.
The deepest reference chain in either demo is page → section → child → image,
supported by the default reference depth of **3**.

## Setup

1. Copy the storefront overlay, restore your custom mapping JSON, and merge the
   selected demo's mapping fragment into
   `src/extensions/contentful/config/model-mappings.json`:
   [About Us mappings](../examples/contentful-about-us/model-mappings.json) or
   [homepage mappings](../examples/contentful-home/model-mappings.json).
   Fresh installations already include both. Preserve unrelated mappings.
   Regenerate the component registry/cartridge metadata and build the storefront;
   confirm the renderer IDs in the corresponding demo section below are registered.
   SFNext discovers both extension routes under `_app`, with normal site/locale prefixes.
2. [Create a personal access token in Contentful](https://app.contentful.com/account/profile/cma_tokens)
   using **Create personal access token**, then supply the write-capable Management
   credential through `CONTENTFUL_CMA_TOKEN` in your private developer environment.
   Guided setup only reads Contentful; these separate provisioning tools require
   permission to create and publish the demo resources. The token is never a command-line argument and must not
   be placed in MRT, browser configuration or source control.
3. Run the selected command from this repository:

   ```sh
   npm run install:demo:about-us -- --storefront /path/to/storefront --apply
   # Or provision the homepage:
   npm run install:demo:home -- --storefront /path/to/storefront --apply
   ```

   Select numbered options in **Space → Environment → Locale** order. Discovery
   lists accessible spaces, environments and labelled aliases, then the supported
   default locale. A single eligible choice is selected automatically.
   Listing access does not establish permission to create or publish resources.

   Explicit `--space-id`, `--environment-id`, and `--locale` flags skip selections
   and are required for noninteractive runs. For EU residency, add
   `--host api.eu.contentful.com --upload-host upload.eu.contentful.com`.
   Custom Management/upload hosts are supported.

   **Optional: inspect a local plan before provisioning.** Use the same demo command
   without `--apply`, for example:

   ```sh
   npm run install:demo:home -- --storefront /path/to/storefront --locale en-US --output /tmp/home-plan.json
   ```

   This makes no API calls. A missing locale is prompted as text. The optional JSON
   contains schemas, content, image paths and stable IDs; an existing output file is
   not overwritten. `--apply` uses the current storefront source, not this plan file.

4. Ensure the site's BM connection selects the **same space and environment** used
   for provisioning, and that its Delivery key can access that environment. The
   tool changes neither BM settings nor MRT secrets. Allow
   [preference synchronization](configuration.md) and Contentful publication
   visibility, then open the demo route with your normal site/locale prefix.

### Re-running and failures

Both commands create missing resources and reuse matching published resources.
Compatible drafts can resume after interruption; conflicting schemas, changed
content or unpublished edits stop the run rather than being overwritten.

Rerun the same command with the same target, locale and source to resume. Already
created resources remain in place after a failure; no destructive rollback or
automatic write retry occurs. The completion receipt confirms published resources
in the Management API, so also verify the storefront after publication becomes
visible. Provisioning never creates environments, changes site settings or deploys MRT.

## About Us

For a smaller Page Designer example, select a provisioned About Us card with
**Contentful Content** rather than the whole page entry.

The demo reproduces the default About Us fallback: title, breadcrumbs, five cards,
a responsive vision/values grid, links and one shared image (`hero-02.webp`). The
existing Contact component remains between the mapped regions, including its
translations, validation, feedback and submission behavior. No messaging backend
or Contentful contact model is introduced.

The seeder reproduces the shipped empty-region fallback and refuses an import
containing authored About Us components. It does not query the site's installed
Page Designer content; inventory a customized site's response or library export
before using this baseline for comparison.

| Content type            | Renderer                 | Purpose                                                         |
| ----------------------- | ------------------------ | --------------------------------------------------------------- |
| `sfnextDemoAboutUs`     | `Contentful.aboutUsPage` | Metadata, breadcrumbs and before/after-contact references.      |
| `sfnextDemoAboutUsCard` | `Contentful.aboutUsCard` | Title, plain-text body, image/alt, CTA and presentation preset. |
| `sfnextDemoAboutUsGrid` | `Contentful.aboutUsGrid` | One referenced card in each responsive column.                  |

The card's presentation preset selects its layout. The shared image asset has ID
`sfnext-demo-about-us-image`.

## Homepage

This demo reproduces the storefront's default homepage fallback rather than any
authored Page Designer homepage content.

The initial order is a four-slide hero carousel, featured products, popular
categories, Women/Men collection cards, and centered “Style for Real Life” text.
Hero autoplay, arrows, dots, accessible labels and destinations follow the source
fallback. Images `hero-01.webp` through `hero-04.webp` become assets
`sfnext-demo-home-image-1` through `sfnext-demo-home-image-4`; images three and four
also supply the collection cards.

| Content type                 | Renderer                      | Purpose                                                                         |
| ---------------------------- | ----------------------------- | ------------------------------------------------------------------------------- |
| `sfnextDemoHome`             | `Contentful.homePage`         | Metadata and ordered `sections` references.                                     |
| `sfnextDemoHomeHeroCarousel` | `Contentful.homeHeroCarousel` | Ordered slides, autoplay, interval, arrows and dots.                            |
| `sfnextDemoHomeHeroSlide`    | `Contentful.homeHeroSlide`    | Image, title, subtitle, CTA and overlay alignment.                              |
| `sfnextDemoHomeProducts`     | `Contentful.homeProducts`     | Heading, category ID, product limit, shop-all link and unavailable message.     |
| `sfnextDemoHomeCategories`   | `Contentful.homeCategories`   | Heading, description, parent category ID and unavailable message.               |
| `sfnextDemoHomeCardGrid`     | `Contentful.homeCardGrid`     | Ordered collection cards.                                                       |
| `sfnextDemoHomeCard`         | `Contentful.homeCard`         | Image, copy, link and accessible label.                                         |
| `sfnextDemoHomeText`         | `Contentful.homeText`         | Plain-text heading and body; no HTML, Markdown or Rich Text document rendering. |

Edit the root's `sections`, carousel's `slides` and grid's `cards` references to
change composition. Changes within configured models require publication;
introducing new models/renderers also requires compatible mappings and deployed code.

Products and categories come from Commerce APIs, not Contentful snapshots. The
initial product section requests up to twelve products from category `root`; the
category section requests children of `root`. Edit their headings, category IDs
and product limit in Contentful. The corresponding catalog data must exist on the site.

Commerce sections load independently, so a failed query shows a section-local
unavailable message while editorial content remains visible. Product limits are
1–24, with at most twelve commerce sections initiating queries per page. The demo
reuses the storefront's native hero, card, product and category views.

## Rendering and Live Preview

Both routes load published Delivery content; query parameters do not enable drafts.
An unavailable root returns **503** with an in-shell error view; that alone
does not prove a Contentful 404. Unresolved child references can be omitted, so
publish and verify the entire graph. Responses use `Cache-Control: no-store` and
`X-Robots-Tag: noindex, nofollow`.

Use the separate [authorized Live Preview route](live-preview.md) to inspect and
refresh editorial content after saves. Inspector targets cover page metadata,
section headings and selected card/slide fields; nested fields may share a target.

The generic preview route previews homepage editorial content, but shows
unavailable messages for commerce sections. Consumers can extend their authorized
preview route to load commerce data as well. Inspector tags do not grant
draft access on either shopper demonstration URL.

## Verify

For both demos, check desktop/mobile layout, images/alt text, links, initial server
HTML, hydration and client navigation. Publish an editorial change and confirm it
appears. Also test unavailable root content and incomplete references.

- **About Us:** compare the default fallback's title, breadcrumbs, five cards,
  grid and contact placement. Confirm existing form validation, feedback and reset behavior.
- **Homepage:** check four slides, autoplay/pause, arrows/dots, keyboard controls,
  accessible CTA labels, products, shop-all navigation, categories, collection cards
  and final text. Publish a section-order change. Invalid category IDs or Commerce
  failures must not suppress the other sections. Compare against the source
  fallback, rather than assuming parity with the currently authored homepage.

Build and typecheck your storefront, then verify in the browser with your deployed
credentials, synchronized preferences, published content, catalog and CSP.
