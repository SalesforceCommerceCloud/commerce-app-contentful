# Contentful Integration Commerce App

This package adds **Contentful Content**, **Contentful Image** and **Contentful Video**
to an existing Salesforce SFNext storefront. Use them directly in routes or through
Page Designer. Entries use storefront renderer mappings; published image/video
assets need no wrapper entries or mappings.

Requires SFNext 2026.7.0 or later, `@salesforce/storefront-next-runtime` 1.1.0 or
later, ECOM compatibility mode 22.7 or later, a configured B2C CLI and a Contentful
space with a Delivery API key. See the
[quick start](https://github.com/SalesforceCommerceCloud/commerce-app-contentful/blob/release/README.md)
for requirements and checkout-based installation.

## Install this extracted package

Run from this extracted, already-built package directory:

```sh
b2c cap install . --site-id YOUR_SITE_ID
```

1. Copy the complete `storefront-next/` overlay into the SFNext repository root,
   including `src/`, `vite-plugins/` and hidden `.claude/` skill directories.
   Matching files are overwritten. Restore custom
   `src/extensions/contentful/config/model-mappings.json` from version control and
   review the diff before building. Keep both included skills with the storefront.
2. In the storefront, run `pnpm add @contentful/live-preview@^4.10.26`.
   [Register `contentfulMappings()` and the media CSP contributor](https://github.com/SalesforceCommerceCloud/commerce-app-contentful/blob/release/docs/configuration.md#storefront-build-and-registration),
   configure mappings, regenerate the registry/cartridge metadata, then build and deploy.
3. Select the site in Business Manager, then open **Merchant Tools → Contentful →
   Configuration → Guided Setup**. Connect with a PAT, select a space, Delivery key
   and enabled environment/alias, then save. Guided Setup only reads Contentful.
4. Use its credential links to copy the keys into the native service credential
   **Password** fields; Services administration permission is required. Apply the
   displayed MRT environment-variable snippet to the deployed environment.
   `CONTENTFUL_CDA_TOKEN` is required. BM saves and local `.env` files do not
   configure deployed MRT secrets; non-secret preferences synchronize from BM.
5. Check **Contentful → Status**. To verify storefront media without a model,
   select a published image in a **Contentful Image** Page Designer component,
   save, publish and check the deployed page. Authors need site-specific full
   **Content Picker** module access alongside Page Designer access; see
   [role setup](https://github.com/SalesforceCommerceCloud/commerce-app-contentful/blob/release/docs/business-manager.md#grant-the-content-picker-permission).

## Guides

- [Configuration, credentials and manual setup](https://github.com/SalesforceCommerceCloud/commerce-app-contentful/blob/release/docs/configuration.md)
- [Direct route embedding with server loaders and React components](https://github.com/SalesforceCommerceCloud/commerce-app-contentful/blob/release/docs/storefront-components.md)
- [Model mappings and renderer authoring](https://github.com/SalesforceCommerceCloud/commerce-app-contentful/blob/release/docs/model-mappings.md)
- [Live Preview](https://github.com/SalesforceCommerceCloud/commerce-app-contentful/blob/release/docs/live-preview.md)
- [About Us and homepage demos](https://github.com/SalesforceCommerceCloud/commerce-app-contentful/blob/release/docs/contentful-demos.md)
- [Troubleshooting](https://github.com/SalesforceCommerceCloud/commerce-app-contentful/blob/release/docs/debugging.md)

The demo routes require Contentful models, entries and assets provisioned separately;
CAP installation does not create them. Live Preview requires separate private
`CONTENTFUL_PREVIEW_TOKEN` and `CONTENTFUL_PREVIEW_SECRET` MRT settings and middleware setup.
