# Contentful Commerce App

Render Contentful entries, images and videos in a Salesforce SFNext storefront,
either directly in routes or through Page Designer. **Contentful Content** maps
entries to registered React components; **Contentful Image** and **Contentful Video**
use published assets without wrapper entries or model mappings. Business Manager
provides site-specific configuration, pickers and connection status. Credentials
stay on the server.

## Requirements

- A B2C Commerce instance/site, configured B2C CLI and an existing SFNext storefront.
  The declared minimum is SFNext 2026.7.0 with
  `@salesforce/storefront-next-runtime` 1.1.0 or later. Media setup also requires
  the [CSP contributor API](docs/configuration.md#allow-contentful-images).
- ECOM compatibility mode **22.7 or later**, selected for the active code version
  under **Administration → Site Development → Code Deployment**.
- A Contentful space and Delivery API key; a Contentful personal access token (PAT)
  for Guided Setup. Page Designer pickers require a modern browser.

## Install

From this checkout:

```sh
npm ci
npm run build
npm exec -- b2c cap install ./dist/package --site-id YOUR_SITE_ID
npm run install:storefront -- /path/to/sfnext-repository
```

Install the assembled `dist/package/`, never the repository root or incomplete
`package/` input tree. For a distributable ZIP, run `npm run package`; output is in
`dist/`. See [development](docs/development.md) for build and validation commands.

The overlay overwrites matching storefront files, including
`src/extensions/contentful/config/model-mappings.json`. Restore custom mappings
from version control before rebuilding and review the destination diff. It also
copies the portable [mapping](docs/ai-model-mappings.md) and
[model-generation](docs/ai-content-models.md) skills; commit both with the storefront.

In the SFNext repository:

1. Run `pnpm add @contentful/live-preview@^4.10.26`, required by the supplied route.
2. [Register mapping validation](docs/configuration.md#register-mapping-validation)
   and [the media CSP contributor](docs/configuration.md#allow-contentful-images).
3. Configure [model mappings](docs/model-mappings.md) for entry rendering.
4. Regenerate the component registry and cartridge metadata through the storefront's
   build / `cartridge:generate` workflow, then build and deploy. See
   [registration details](docs/configuration.md#storefront-build-and-registration).

## Configure and verify

1. Select the site in Business Manager and open **Merchant Tools → Contentful →
   Configuration → Guided Setup**. [Connect with a PAT and select a space, key and
   environment](docs/configuration.md#guided-setup), then save.
2. Copy the discovered keys into the native service credential **Password** fields
   using the provided links. Apply the displayed MRT environment-variable snippet
   to the deployed storefront environment. BM saves and local `.env` files do not
   configure deployed MRT secrets. `CONTENTFUL_CDA_TOKEN` is required; non-secret
   preferences synchronize from BM within five minutes.
3. Open **Contentful → Status** to check the BM connection. It does not validate
   storefront mappings or MRT credentials.
4. For a simple end-to-end check, publish an image asset, add **Contentful Image**
   to a Page Designer region rendered by your storefront, select the image, save
   and publish the page, then verify it on the deployed storefront. Authors need
   the site's [Content Picker permission](docs/business-manager.md#grant-the-content-picker-permission)
   as well as Page Designer access.

[Configuration](docs/configuration.md) covers manual setup, settings and separate
ECOM/MRT credentials. [Live Preview](docs/live-preview.md) adds draft access,
save-based refresh and optional field inspection.

## Use the integration

- [Embed entries, images and videos directly in route markup](docs/storefront-components.md)
  with the `loadContentfulEntry`, `loadContentfulImage` and `loadContentfulVideo`
  server helpers and their matching React components.
- [Render Contentful-driven pages](docs/contentful-pages.md) or use the
  [Page Designer pickers](docs/business-manager.md#page-designer-content-picker).
- [Configure mappings and author renderers](docs/model-mappings.md), or use the
  [AI mapping skill](docs/ai-model-mappings.md).
- [Set up the About Us and homepage demonstrations](docs/contentful-demos.md).
  They add `/contentful-about-us` and `/contentful-home` without replacing ordinary
  routes. Check the demo's component requirements before building the full overlay.
- [Troubleshoot connections and rendering](docs/debugging.md).

## Component Authoring

See [renderer authoring and mappings](docs/model-mappings.md#component-authoring)
for a complete component example and [Live Preview](docs/live-preview.md) for
optional editing support.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md)
and [agent guidance](AGENTS.md). Report vulnerabilities using [SECURITY.md](SECURITY.md).
This project is licensed under [Apache License 2.0](LICENSE.txt).
