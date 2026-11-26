# Contentful Commerce App

The Contentful Commerce App provides a streamlined integration and adoption path for Salesforce Commerce customers to leverage [Contentful](https://www.contentful.com/) content in their [Storefront Next](https://github.com/SalesforceCommerceCloud/storefront-next-template) storefronts. The Contentful integration is comprised of 4 parts, all contained in this repository:

- **[The Contentful Commerce App](docs/configuration.md)**: Installable via the [App Catalog](https://github.com/SalesforceCommerceCloud/commerce-apps) in Business Manager, this provides a structured configuratioon surface to connect a Contentful environment with a site, as well as custom property editors that support the use of Contentful in Page Designer and configure storefront rendering.
- **[Storefront Next Overlay](docs/storefront-next.md)**: Components, routes, middleware, and build plugins that enable Contentful content to be mapped to React components and rendered on the storefront. This includes support for [Live Preview](https://www.contentful.com/developers/docs/tutorials/preview/live-preview/) in Contentful.
- **[Demo Pages & Components](docs/contentful-demos.md)**: Scripts to create a Contentful model and content entries that render the standard Storefront Next Home and About Us pages using the provided components.
- **[Model Mapping Tools & AI Skills](docs/model-mapping-tools.md)**: Scripts and AI skills that allow coding assistants to easily manage [the maping between storefront React components and Contentful models](docs/model-mappings.md).

## Requirements

- A B2C Commerce instance/site, configured B2C CLI and an existing SFNext storefront (release 2026.7.0 or later).
  - ECOM compatibility mode **22.7 or later**, selected for the active code version
    under **Administration → Site Development → Code Deployment**.
- A Contentful space and assocaited API key.

## Quick Start

1. Install the **Contentful Integration** from the App Catalog in Business Manager for your site.
   i. Complete the Guided Setup under the new **Contentful → Configuration** page in Business Manager.
2. Install the Storefront Next overlay in one of these ways:
   i. If your site has a connected GitHub repository, installing the **Contentful Integration** will automatically open a PR against your repository that includes the overlay files.
   ii. Clone this repository and copy the overlay to a local copy of your storefront by running: `npm run install:storefront -- /path/to/sfnext-repository`.
3. Configure your storefront to utilize the Contentful middleware and build tooling:
   i. Run `pnpm add @contentful/live-preview@^4.10.26` to enable Live Preview support using the Contentful integration library.
   ii. [Register mapping validation](docs/storefront-next.md#register-mapping-validation)
   and [the media CSP contributor](docs/storefront-next.md#allow-contentful-images).
   iv. Build and deploy the updated storefront.
4. (Optional) Configure [Live Preview](https://www.contentful.com/developers/docs/tutorials/preview/live-preview/#setup) in Contentful, pointing to your newly-deployed storefront.
   i. Using the route provided by the Storefront Next overlay, the Preview uRL you configure in Contentful will look like: `https://my-storefront.com/MarketStreet/en-US/contentful-preview?entryId={entry.sys.id}&cf_locale={locale}&cfpreview=very_long_unique_identifier_configured_in_Business_Manager`
5. (Optional) [Set up the About Us and Homepage demonstrations](docs/contentful-demos.md).

## Next Steps

These more detailed docs provide guidance and examples illustrating how to incorporate Contentful content into a storefront and customize the display of that content:

- [Embed entries, images and videos directly in route markup](docs/storefront-components.md)
  with the `loadContentfulEntry`, `loadContentfulImage` and `loadContentfulVideo`
  server helpers and their matching React components.
- [Render Contentful-driven pages](docs/examples/contentful-pages.md) or use the
  [Page Designer pickers](docs/configuration.md#page-designer-content-picker).
- [Configure mappings and author renderers](docs/model-mappings.md), or use the
  [AI mapping skill](docs/ai-model-mappings.md).
- [Author new components that render Contentful content](docs/examples/component-authoring.md)
- [Troubleshoot connections and rendering](docs/debugging.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md)
and [agent guidance](AGENTS.md). Report vulnerabilities using [SECURITY.md](SECURITY.md).
This project is licensed under [Apache License 2.0](LICENSE.txt).
