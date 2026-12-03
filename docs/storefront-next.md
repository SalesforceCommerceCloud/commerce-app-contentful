# Storefront Next Overlay

[Overview](../README.md) · [Contentful Integration Commerce App](commerce-app.md) · [Examples](storefront-components.md)

The Storefront Next aspects of the Contentful integration match the standard Storefront Next template directory and extension structure. You can install them as an overlay (a directory copy), which minimizes manual configuration steps. The Storefront Next overlay provides these integration features:

- A Vite build plugin that validates [Contentful mappings](model-mappings.md)
- A route supporting Contentful [Live Preview](https://www.contentful.com/developers/docs/tutorials/preview/live-preview/)
- Page Designer components that incorporate common Contentful resources:
  - [Contentful Image](../package/storefront-next/src/components/contentful-image/index.tsx): Select and display published Contentful image assets
  - [Contentful Video](../package/storefront-next/src/components/contentful-video/index.tsx): Select and display published Contentful video assets
  - [Contentful Content](../package/storefront-next/src/components/contentful-content/index.tsx): Select and display a published Contentful entry that has a React component [mapping](model-mappings.md)
- A centralized [mapping](model-mappings.md) mechanism to resolve Contentful content to storefront React components
- A Content Security Policy (CSP) contributor that permits the browser to load Contentful resources
- Libraries that incorporate Contentful content directly into storefront pages and components
- Demo routes and associated components that showcase:
  - The ["Home" page](../package/storefront-next/src/extensions/contentful/routes/_app.contentful-home.tsx): A page equivalent to the default Storefront Next homepage, rendered from complex Contentful content
  - The ["About Us" page](../package/storefront-next/src/extensions/contentful/routes/_app.contentful-about-us.tsx): A page equivalent to the default Storefront Next About Us page, rendered from complex Contentful content

## Installation

### Automatic

When you install the Contentful Integration Commerce App in Business Manager, the Commerce Apps platform can try to create a pull request (PR) that contains the overlay files in the site's connected GitHub repository, if one exists.

### Manual

Before the first overlay installation, run this in the storefront after installing
its dependencies. The command creates the extension and registers it for locale
aggregation:

```sh
pnpm exec sfnext extensions create \
  --name Contentful \
  --description "Contentful Commerce App integration"
```

Run this command once, before you copy the overlay. It rejects an existing `contentful` directory. To update an already registered installation, use only the following copy command.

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

Contentful Live Preview support requires the Contentful Live Preview SDK. Install it in the storefront by running `pnpm add @contentful/live-preview@^4.10.26`.

## Configuration

After you install the overlay, complete the configuration steps in this section to fully incorporate the Contentful integration into the storefront.

After you complete these changes, build and redeploy the storefront, including the metadata cartridges, by running `pnpm build && pnpm sfnext push && pnpm cartridge:deploy`.

> [!NOTE]
> The storefront Contentful integration depends on Managed Runtime environment variables to access the connected Contentful environment. Remember to complete Guided Setup on the **Contentful > Configuration** page in Business Manager.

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

It permits standard US and EU Contentful image and video origins while retaining the storefront's existing CSP. Add custom media or caption origins explicitly. See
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
- **Custom rendering:** [write a renderer](examples/component-authoring.md) and
  map its props, manually or with the [mapping tools](model-mapping-tools.md).
- **Draft preview:** follow [Live Preview setup](live-preview.md#setup).
