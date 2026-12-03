# Contentful Integration Commerce App

The Contentful Integration Commerce App provides a streamlined integration and adoption path for Salesforce B2C Commerce customers to use [Contentful](https://www.contentful.com/) content in their [Storefront Next](https://github.com/SalesforceCommerceCloud/storefront-next-template) storefronts. The integration has four parts, all in this repository:

- **[Contentful Integration Commerce App](docs/commerce-app.md)**: Install this app from the [App Catalog](https://github.com/SalesforceCommerceCloud/commerce-apps) in Business Manager. It adds a **Contentful** section under **Merchant Tools**, where you connect a Contentful environment to a site. It also provides custom property editors for using Contentful in Page Designer.
- **[Storefront Next Overlay](docs/storefront-next.md)**: Components, routes, middleware, and build plugins that map Contentful content to React components and render it on the storefront. They also support [Live Preview](https://www.contentful.com/developers/docs/tutorials/preview/live-preview/) in Contentful.
- **[Demo Pages and Components](docs/contentful-demos.md)**: Scripts that create a Contentful model and content entries. The entries render the standard Storefront Next Home and About Us pages with the provided components.
- **[Model Mapping Tools and AI Skills](docs/model-mapping-tools.md)**: Scripts and AI skills that help coding assistants manage [the mapping between storefront React components and Contentful models](docs/model-mappings.md).

## Requirements

- A B2C Commerce instance or site, a configured B2C CLI, and an existing Storefront Next storefront (release 2026.7.0 or later).
  - Set the B2C Commerce compatibility mode to 22.7 or later for the active code version. Go to **Administration > Site Development > Code Deployment**.
- A Contentful space and its API key.

## Quick Start

1. Install the Contentful Integration Commerce App from the App Catalog in Business Manager for your site.

   - Complete **Guided Setup** on the new **Contentful > Configuration** page.

2. Install the Storefront Next overlay in one of these ways:

   - If your site has a connected GitHub repository, request a storefront pull request during installation. The installation tries to create a pull request that contains the overlay files. If it succeeds, review and merge the pull request.
   - Alternatively, follow the [manual overlay installation](docs/storefront-next.md#manual) steps to register Contentful and copy the files into your storefront.

3. Configure your storefront to use the Contentful middleware and build tooling:

   1. Run `pnpm add @contentful/live-preview@^4.10.26` to add the Contentful library that supports Live Preview.
   2. [Register mapping validation](docs/storefront-next.md#register-mapping-validation)
      and [the media Content Security Policy (CSP) contributor](docs/storefront-next.md#allow-contentful-images).
   3. Build and deploy the updated storefront.

4. (Optional) [Configure Live Preview](docs/live-preview.md#setup) in Contentful and point it to your newly deployed storefront.
5. (Optional) [Set up the About Us and Home page demos](docs/contentful-demos.md).

## Next Steps

These guides show how to add Contentful content to a storefront and customize how it displays:

- [Embed entries, images, and videos directly in route markup](docs/storefront-components.md)
  with the `loadContentfulEntry`, `loadContentfulImage`, and `loadContentfulVideo`
  server helpers and their matching React components.
- [Render Contentful-driven pages](docs/examples/contentful-pages.md) or use the
  [Page Designer pickers](docs/commerce-app.md).
- [Configure mappings and write renderers](docs/model-mappings.md), or use the
  [AI mapping skill](docs/ai-model-mappings.md).
- [Write new components that render Contentful content](docs/examples/component-authoring.md).
- [Troubleshoot connections and rendering](docs/debugging.md).
- Follow the [development guide](docs/development.md) to develop or build this integration locally.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md),
and the [agent guidance](AGENTS.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).
This project is licensed under the [Apache License 2.0](LICENSE.txt).
