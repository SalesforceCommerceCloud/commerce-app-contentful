# Contentful Commerce App

Use Contentful entries, images and videos directly in your Salesforce SFNext React
storefront, or let authors place them through Page Designer. All three components
share the same pattern: load by ID in a server route, then render the returned `data`.
See [copy-ready examples without Page Designer](docs/storefront-components.md) for
each component and a page combining all three.

**Contentful Content** renders an entry using storefront JSON mappings and your
registered React components. The included About Us and homepage demos supply page, editorial and
commerce-section renderers. Use it for a section, linked content, or an entire
[Contentful-driven page](docs/contentful-pages.md).

**Contentful Image** and **Contentful Video** load published assets directly,
without wrapper entries or model mappings. Images include responsive sources;
videos include native controls, optional posters and WebVTT captions. For Page
Designer authoring, see [image selection](docs/business-manager.md#page-designer-image-picker)
and [video setup](docs/contentful-video.md).

Content is fetched and mapped on the storefront server; credentials stay out
of the browser. Business Manager provides connection settings, an entry picker,
and a connection-health check. The installed app is named **Contentful Integration**.
The site-specific [Contentful management module](docs/business-manager.md) provides
Status, Configuration and Content Picker pages.

## Before you start

You need a B2C Commerce instance/site, an existing SFNext storefront, configured
B2C CLI credentials, and a Contentful account with access to a space and its Delivery API keys.
Guided Setup lets you select an existing key rather than copying connection details by hand. The core embedded-content integration declares
SFNext 2026.7.0 (July 2026), with `@salesforce/storefront-next-runtime` 1.1.0 or
later for `EmbeddedSubtreeProvider`; the image setup also requires the CSP
contributor API described in [configuration](docs/configuration.md#allow-contentful-images).
The supplied homepage demo also requires compatible native storefront views; check
[its component requirements](docs/contentful-demos.md#requirements) before building the full overlay.

The CAP requires ECOM code compatibility mode **22.7 or later** and modern browsers
for the Page Designer picker. Set/check the compatibility mode on the target code
version in **Business Manager → Administration → Site Development → Code Deployment**;
the CAP does not change it.

Commands below run from this repository root unless noted otherwise. Distributable
cartridge sources live in `src/package/cartridges/`; other CAP assets live in `package/`.
Build the installable CAP in `dist/package/`; development dependencies stay outside it.

## Install

1. Build and install the CAP on your target site:

   ```sh
   npm ci
   npm run build
   npm exec -- b2c cap install ./dist/package --site-id YOUR_SITE_ID
   ```

   This installs the site and Business Manager cartridges and configuration data.
   Both cartridges must be in the active code version.

2. Copy the storefront integration into your SFNext repository:

   ```sh
   npm run install:storefront -- /path/to/sfnext-repository
   ```

   This merges the complete `package/storefront-next/` overlay into the repository,
   overwriting matching files and retaining unrelated files. This includes your custom
   `src/extensions/contentful/config/model-mappings.json`: restore it from version
   control after each copy and before validation/rebuilding. Review the storefront diff.
   The overlay also installs [mapping](docs/ai-model-mappings.md) and
   [model-generation](docs/ai-content-models.md) skills under `.claude/skills/`.
   Commit both skills with your storefront.

3. In the SFNext repository, install the SDK required by the supplied preview route:

   ```sh
   pnpm add @contentful/live-preview@^4.10.26
   ```

   Regenerate the component registry and cartridge metadata using its build /
   `cartridge:generate` workflow. Confirm `Content.contentfulContent`,
   `Content.contentfulImage`, and `Content.contentfulVideo` are registered with their server loaders.
   See [storefront setup details](docs/configuration.md#storefront-build-and-registration)
   if your template differs.

4. [Register the mapping Vite plugin](docs/configuration.md#register-mapping-validation)
   by importing `contentfulMappings` from `./vite-plugins/contentful-mappings` in
   `vite.config.ts` and adding `contentfulMappings()` to its existing plugins.
   [Register the Contentful media CSP contributor](docs/configuration.md#allow-contentful-images)
   in the storefront security middleware. Review/edit
   `src/extensions/contentful/config/model-mappings.json`, then build and deploy SFNext.
   The registered plugin validates mapping structure and renderer registration on every fresh development startup
   and build; restart development after edits. Verify registered renderers and mapped
   prop compatibility through storefront tests and the deployed page.

To create a distributable ZIP, run `npm run package` (output in `dist/`),
which builds the CAP before packaging. Install the ZIP with
`npm exec -- b2c cap install ./dist/contentful-v1.0.0.zip --site-id YOUR_SITE_ID`.

## Configure

Use **Guided Setup** as the recommended connection setup path. It discovers your
Contentful spaces, keys and environments, checks key grants, and saves the shared
connection settings. See [full configuration and optional settings](docs/configuration.md)
for the reference and manual alternatives.

1. Select your site in Business Manager and open **Merchant Tools → Contentful →
   Configuration → Guided Setup**. A connection administrator needs the site's
   **Configuration** permission; see [BM permissions](docs/business-manager.md).
2. Use the personal access token link in the instructions to open Contentful. Enter a PAT, select the region and choose **Connect to Contentful**.
   Guided Setup only reads Contentful; it does not perform Contentful write operations.
   See [PAT connection and Guided Setup](docs/guided-setup/README.md) for details.
3. Select a space, then a Delivery API key from that space, then one of the environments or aliases enabled for that key. Choose
   **Save**. Both API keys are retrieved and the selected environment grant is checked before saving.
   Connectivity is validated after you set the native service credential passwords.
4. Use the Guided Setup credential links to copy each key and set it in the
   native service credential **Password** field. Save in each editor; the credential status updates automatically after page
   loads and popup closure. Then copy the **MRT Environment Variables** snippet displayed after saving and apply
   it to the associated deployed MRT environment. `CONTENTFUL_CDA_TOKEN` is required.
   A local `.env` configures local development only; saving in BM does not apply MRT
   secrets. The snippet disappears when you leave or reload the page.
5. For entry rendering, configure
   `src/extensions/contentful/config/model-mappings.json` in your storefront, then
   build and deploy. Follow the [mapping guide](docs/model-mappings.md) or use the
   [AI mapping skill](docs/ai-model-mappings.md) to generate mappings from your live
   Contentful models and storefront components. **Contentful Image** and
   **Contentful Video** need no entry models or renderer mappings.

Non-secret settings synchronize from BM to the storefront server; allow up to five
minutes. Keep the storefront's site-context/data-store middleware enabled. Tokens
remain private and must be configured separately in each runtime. Optional live
preview additionally uses `CONTENTFUL_PREVIEW_TOKEN` and `CONTENTFUL_PREVIEW_SECRET`;
see [Live Preview setup](docs/live-preview.md).

To enter or adjust settings manually, expand **Connected Environment** on the same
Configuration page. **Space ID** and the site’s Delivery service credential password are required; other fields
have defaults. **Content Retrieval** contains reference depth, retries and timeout.

## Use directly in storefront markup

Load by ID in your route's server loader:

```tsx
const image = await loadContentfulImage({ assetId: "YOUR_IMAGE_ID", context });
```

Then render the helper's data:

```tsx
<ContentfulImage data={loaderData.image} />
```

`loadContentfulEntry()` / `ContentfulContent` and `loadContentfulVideo()` /
`ContentfulVideo` work the same way. The [direct embedding guide](docs/storefront-components.md)
includes full imports, complete route examples, optional video posters, and failure
handling. No Page Designer page or picker selection is needed.

## Use and verify

1. Open **Merchant Tools → Contentful → Status** and check the Delivery connection.
   Status also checks Preview access when a Preview key is configured. The installed
   app's connection-health hook checks Delivery only. Neither validates mappings,
   renderers or MRT credentials.
2. For a quick test without model configuration, publish an image asset in
   Contentful. Open a Page Designer page whose SFNext route renders its regions,
   add **Contentful Image**, choose an image in the dialog and apply the selection.
   Save, publish and verify the image on the deployed storefront.
3. To test entry rendering, [provision the About Us demo](docs/contentful-demos.md#about-us)
   and select one of its published card entries. The supplied JSON includes its
   mapping. After building and deploying, add **Contentful Content** in Page
   Designer, search by entry ID or text, select the card, then save, publish and
   verify it.

Authors need site-specific **Content Picker** module access; follow
[the role permission setup](docs/business-manager.md#grant-the-content-picker-permission).
Picker results use published Delivery content and are queried as you type; see
[picker access and search](docs/business-manager.md#page-designer-content-picker).
The **Content Picker** management page links to the configured Contentful content
models. If content is missing, start with [troubleshooting and logs](docs/debugging.md).

## Storefront demonstrations

The CAP supplies two separate routes inside the existing storefront shell:

- [`/contentful-about-us`](docs/contentful-demos.md#about-us): the default About Us copy,
  cards and image with the existing contact form unchanged.
- [`/contentful-home`](docs/contentful-demos.md#homepage): the richer homepage fallback with
  Contentful-controlled section order, hero carousel, collection cards and text,
  plus current products/categories fetched through Commerce APIs.

Use the [shared demo setup guide](docs/contentful-demos.md#setup) to provision
models, entries and images for either route.

## More information

- [Contentful live preview: supplied route, setup and customization](docs/live-preview.md)
- [Embed content, images and videos without Page Designer](docs/storefront-components.md)
- [Contentful-driven routes and whole-page example](docs/contentful-pages.md)
- [Configuration and CSP](docs/configuration.md)
- [Configure your model mappings](docs/model-mappings.md)
- [Generate mappings with the AI skill](docs/ai-model-mappings.md)
- [Generate missing Contentful models from storefront components](docs/ai-content-models.md)
- [Included content models and starter mapping JSON](docs/included-content-models.md)
- [Troubleshooting and diagnostic filters](docs/debugging.md)
- [Development and validation](docs/development.md)
- [AI / agent context](AGENTS.md)

## Component Authoring

A Contentful renderer is a deployed SFNext React component with Page Designer
registration metadata. It accepts mapped JSON props directly and supports SSR and
hydration; do not give it an independent server or client component loader.

Create a module such as `src/components/article/index.tsx`:

```tsx
import { Component } from "@/lib/decorators/component";
import { RegionDefinition } from "@/lib/decorators/region-definition";

@Component("article", { name: "Article", group: "Contentful" })
@RegionDefinition([])
export class ArticleMetadata {}

export interface ArticleProps {
  heading?: string | null;
  body?: string | null;
  className?: string;
}

export default function Article({ heading, body, className }: ArticleProps) {
  return (
    <section className={className}>
      {heading && <h2>{heading}</h2>}
      {body && <p>{body}</p>}
    </section>
  );
}
```

Regenerate the storefront registry/cartridge metadata and deploy. Confirm
`Contentful.article` appears in `src/lib/page-designer/static-registry.ts`.
For a Contentful type `article` with `title` (Short text) and `body` (Long text),
add this entry to the complete JSON object in
`src/extensions/contentful/config/model-mappings.json`:

```json
{
  "article": {
    "renderer": "Contentful.article",
    "fields": { "heading": "title", "body": "body" }
  }
}
```

The file is the complete configuration; `{}` disables all models, with no default
fallback. With the [mapping Vite plugin registered](docs/configuration.md#register-mapping-validation),
each fresh development startup and build validates the mapping structure and renderer registration. Restart
development after edits; rebuild and deploy after every mapping change. Prop types must match the selected field
values; the CAP does not convert Rich Text documents into strings or expand every
link inside a JSON object. For referenced child components, declare the region in
`@RegionDefinition`, accept the injected `component` prop, and render the matching
`<Region component={component} regionId="…" />`. See [mapping and region requirements](docs/model-mappings.md).

### Live Preview and editing support

No extra component code is needed for save-based preview refresh. Complete the
[Live Preview setup](docs/live-preview.md#setup) and use the supplied preview route,
or wrap an existing page as described in [customization](docs/live-preview.md#preview-within-an-existing-storefront-page).

For optional click-to-edit inspection, accept the injected `component` prop and
tag displayed fields using their React prop names. Keep the metadata and
`ArticleProps` above, and replace the renderer function with:

```tsx
import type { ComponentType } from "@/components/region";
import { useContentfulInspector } from "@/extensions/contentful/lib/content-preview";

type PreviewArticleProps = ArticleProps & { component?: ComponentType };

export default function Article({ heading, body, className, component }: PreviewArticleProps) {
  const tags = useContentfulInspector(component);
  return (
    <section className={className}>
      {heading && <h2 {...tags("heading")}>{heading}</h2>}
      {body && <p {...tags("body")}>{body}</p>}
    </section>
  );
}
```

Enable `inspector` on the preview provider after verifying tagging coverage; see
[optional Inspector support](docs/live-preview.md#inspector-support-optional).
Editing updates the source fields in Contentful. Page Designer selects the outer
Contentful entry; generated descendants remain read-only there.
`@AttributeDefinition` is needed only for props independently edited in Page
Designer, not for props populated through Contentful mappings. If the same renderer
is also placed directly in Page Designer, define those attributes separately.

## Contributing

See the [contributing guide](CONTRIBUTING.md) for contribution guidelines and the
Salesforce Contributor License Agreement. Contributors are expected to follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Report security vulnerabilities through the process in [SECURITY.md](SECURITY.md).

## License

This project is licensed under the [Apache License, Version 2.0](LICENSE.txt).
