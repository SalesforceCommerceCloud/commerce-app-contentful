# Storefront Next Overlay

[Overview](../README.md) · [Commerce App](commerce-app.md) · [Examples](storefront-components.md)

The Storefront Next aspects of the Contentful integration are organized to match the standard Storefront Next template directory and extension structure, allowing installation as an overlay (i.e., a directory copy) and minimizing manual configuration steps. The Storefront Next overlay provides these integration features:

- A Vite build plugin that validates [Contentful mappings](model-mappings.md)
- A route supporting Contentful [Live Preview](https://www.contentful.com/developers/docs/tutorials/preview/live-preview/)
- Page Designer components that incorporate common Contentful resources:
  - [Contentful Image](../package/storefront-next/src/components/contentful-image/index.tsx) - enables the selection and display of published Contentful image assets
  - [Contentful Video](../package/storefront-next/src/components/contentful-video/index.tsx) - enables the selection and display of published Contentful video assets
  - [Contentful Content](../package/storefront-next/src/components/contentful-content/index.tsx) - enables the selection and display of a published Contentful entry, provided it has a React component [mapping](model-mappings.md)
- A centralized [mapping](model-mappings.md) mechanism to resolve Contentful content to storefront React components
- A Content Security Policy (CSP) contributor that permits the browser to load Contentful resources
- Libraries to enable Contentful content to be incorporated directly into the storefront pages and components
- Demo routes and associated components to showcase:
  - The ["Home" page](../package/storefront-next/src/extensions/contentful/routes/_app.contentful-home.tsx) - equivalent to the Storefront Next default home page - rendered from complex content from Contentful
  - The ["About Us" page](../package/storefront-next/src/extensions/contentful/routes/_app.contentful-about-us.tsx) - equivalent to the same Storefront Next default page - rendered from complex content from Contentful

## Installation

### Automatic

When the **Contentful Integration** Commerce App is installed via Business Manager, the Commerce Apps platform can attempt to raise a PR containing the overlay files against a connected GitHub repository (if present) for the site.

### Manual

Before the first overlay installation, run this in the storefront after installing
its dependencies. The command creates the extension and registers it for locale
aggregation:

```sh
pnpm exec sfnext extensions create \
  --name Contentful \
  --description "Contentful Commerce App integration"
```

Run this once, before copying: it rejects an existing `contentful` directory. For
updates to an already registered installation, use only the copy command below.

Then, from this repository, install the tooling and copy the overlay:

```sh
npm ci
npm run install:storefront -- /path/to/sfnext-repository
```

> [!NOTE]
> Copying overwrites matching files, including any existing mapping configuration. Review the diff
> and restore custom mappings before rebuilding. The SDK dependency is required
> to build the supplied route even when Live Preview is disabled.

### Live Preview

Contentful Live Preview support requires the installation of the Contentful Live Preview SDK, which can be installed in the storefront by running `pnpm add @contentful/live-preview@^4.10.26`.

## Configuration

Once the overlay is installed, complete the additional configuration steps in this section to fully incorporate the Contentful integration into the storefront.

Once these changes have been completed, build and redeploy the storefront, including the metadata cartridges: `pnpm build && pnpm sfnext push && pnpm cartridge:deploy`.

> [!NOTE]
> The storefront Contentful integration depends upon Managed Runtime environment variables to access the connected Contentful environment. Remember to complete the Guided Setup under the **Contentful → Configuration** page in Business Manager.

### Register Mapping Validation

In the storefront's `vite.config.ts`, append `contentfulMappings()` to the existing
plugins, keeping the rest of the configuration:

```ts
import { defineConfig } from "vite";
import { contentfulMappings } from "./vite-plugins/contentful-mappings";

export default defineConfig({
  // Keep the existing configuration.
  plugins: [
    // Keep the existing plugins here.
    contentfulMappings(),
  ],
});
```

The plugin checks mapping structure and registered renderer IDs at development
startup and build. Restart development after mapping edits. See the
[mapping reference](model-mappings.md) for authoring and validation limits.

### Allow Contentful Images

Register the media CSP contributor in
`src/middlewares/security-headers.server.ts`:

```ts
import { createContentfulCspContributor } from "@/extensions/contentful/lib/csp.server";
```

Append it to the existing contributors passed to `createSecurityHeadersMiddleware`:

```ts
const contributors = [
  // Keep the storefront's existing contributors here.
  createContentfulCspContributor(),
];

middleware = createSecurityHeadersMiddleware(config.security?.headers ?? {}, contributors);
```

It permits standard US/EU Contentful image and video origins while retaining the
storefront's existing CSP. Add custom media or caption origins explicitly; see
[video settings](contentful-video.md#csp-captions-and-verification).

### Register Preview Middleware

In the storefront's `src/root.tsx`, insert the preview middleware before security
headers while retaining existing middleware:

```ts
import { contentPreviewMiddleware } from "@/extensions/contentful/lib/content-preview.server";

export const middleware = [
  // Keep existing earlier middleware.
  contentPreviewMiddleware,
  securityHeadersMiddleware,
  // Keep the remaining existing middleware.
];
```

This authorizes preview requests, permits Contentful framing, and prevents caching
of preview responses.

## Usage

- **Page Designer:** add Contentful Content, Image, or Video to a rendered region,
  select published content, then save and publish. Authors need the
  [Content Picker permission](commerce-app.md#grant-the-content-picker-permission).
- **Route markup:** use the [server helpers](storefront-components.md) to load
  entries or assets and pass their data to React components.
- **Custom rendering:** [author a renderer](examples/component-authoring.md) and
  map its props, manually or with the [mapping tools](model-mapping-tools.md).
- **Draft preview:** follow [Live Preview setup](live-preview.md#setup).
