# About Us Demonstration

[Demo setup](../contentful-demos.md#contentful-models) · [Overlay](../storefront-next.md)

## Install and Configure

Complete the [shared requirements and provisioning steps](../contentful-demos.md#installation),
using `npm run install:demo:about-us -- --storefront /path/to/storefront --apply`.
Publish the root entry `sfnext-demo-about-us` and its references, then open
`/contentful-about-us` with your normal site and locale prefix.

## About Us

For a smaller Page Designer example, select a provisioned About Us card with
**Contentful Content** rather than the whole page entry.

The demo reproduces the default About Us fallback: title, breadcrumbs, five cards,
a responsive vision and values grid, links, and one shared image (`hero-02.webp`). The
existing Contact component remains between the mapped regions, including its
translations, validation, feedback, and submission behavior. No messaging backend
or Contentful contact model is introduced.

The seeder reproduces the shipped empty-region fallback and refuses an import
containing authored About Us components. It does not query the site's installed
Page Designer content; inventory a customized site's response or library export
before using this baseline for comparison.

| Content type            | Renderer                 | Purpose                                                          |
| ----------------------- | ------------------------ | ---------------------------------------------------------------- |
| `sfnextDemoAboutUs`     | `Contentful.aboutUsPage` | Metadata, breadcrumbs, and before/after-contact references.      |
| `sfnextDemoAboutUsCard` | `Contentful.aboutUsCard` | Title, plain-text body, image/alt, CTA, and presentation preset. |
| `sfnextDemoAboutUsGrid` | `Contentful.aboutUsGrid` | One referenced card in each responsive column.                   |

The card's presentation preset selects its layout. The shared image asset has ID
`sfnext-demo-about-us-image`.
