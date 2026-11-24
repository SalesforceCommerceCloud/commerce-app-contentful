# Contentful live preview

This guide covers the supplied SFNext preview route.

[Quick start](../README.md) · [Configuration](configuration.md) · [Contentful-driven pages](contentful-pages.md)

Preview draft Contentful entries using your storefront's React components. The CAP
provides `/contentful-preview`; saves refresh its server-rendered content.

## Setup

### Install the storefront files

Complete the [CAP quick start](../README.md), including connection settings on
**Merchant Tools → Contentful → Configuration** and model mappings in
`src/extensions/contentful/config/model-mappings.json` before rebuilding/deploying. The CAP connection-health hook uses only the Delivery API and does not enable storefront drafts. Configure MRT preview credentials separately below.
If the quick start already installed the current overlay, skip this copy. To install
or update it, run from the CAP repository:

```sh
npm run install:storefront -- /path/to/storefront
```

An update overwrites `src/extensions/contentful/config/model-mappings.json`. Restore
your custom mapping file from version control after copying.
[Register the mapping Vite plugin](configuration.md#register-mapping-validation)
in the storefront before building; its `contentfulMappings()` entry in the existing
plugins validates structure and renderer registration on every fresh development startup and build. Restart
development after mapping edits.

In the storefront, install the SDK and regenerate the registry/cartridge metadata:

```sh
pnpm add @contentful/live-preview@^4.10.26
pnpm cartridge:generate
```

The overlay includes the [preview route](../package/storefront-next/src/extensions/contentful/routes/_empty.contentful-preview.tsx).
SFNext discovers it on rebuild; you do not need to create a route. The SDK is a
build dependency even if preview access is not configured. For custom routing or
source monorepos, see [storefront setup](configuration.md#storefront-build-and-registration).

### Configure MRT

Set these **private** variables locally and on the deployed MRT environment:

```dotenv
CONTENTFUL_CDA_TOKEN=YOUR_DELIVERY_TOKEN
CONTENTFUL_PREVIEW_TOKEN=YOUR_CONTENT_PREVIEW_API_TOKEN
CONTENTFUL_PREVIEW_SECRET=YOUR_RANDOM_PREVIEW_ACCESS_SECRET
```

Use a Content Preview API key and a separate access secret. Generate the secret,
for example with `openssl rand -hex 32`, and set it directly as
`CONTENTFUL_PREVIEW_SECRET` in MRT and your local development `.env`. The same
value authorizes the Contentful preview URLs. **Configuration → Live Preview**
provides a reminder; the secret is never entered or stored in BM. When rotating
it, update the MRT variable and Contentful preview URLs together.
Ordinary shopper requests always receive published content. A local `.env` does
not configure deployed MRT.

Configure the Space ID, Environment and optional Preview API host
in **Merchant Tools → Contentful → Configuration**. MRT reads these synchronized
preferences on the server. Preview locale comes from `cf_locale` when supplied,
otherwise from the active SFNext site context. Salesforce and Contentful use the
same locale identifiers. No locale configuration is needed in BM or MRT.
See [configuration settings](configuration.md#mrt-connection-and-optional-settings).

The access secret goes in the preview URL; restrict access to that URL/settings and
remove `cfpreview` from logs and analytics. Never put Contentful API tokens in URLs
or public configuration. [Contentful's shared-secret example](https://www.contentful.com/blog/elevate-your-contentful-and-next-js-workflow-with-live-preview/)
explains the draft-access pattern.

### Register preview middleware

[Register the Contentful image contributor](configuration.md#allow-contentful-images).
Then import the preview middleware in the storefront's `src/root.tsx` and insert
it **before** `securityHeadersMiddleware`, preserving the rest of the existing array:

```ts
import { contentPreviewMiddleware } from "@/extensions/contentful/lib/content-preview.server";

export const middleware = [
  // Keep existing earlier middleware.
  contentPreviewMiddleware,
  securityHeadersMiddleware,
  // Keep the remaining existing middleware.
];
```

The middleware authorizes preview requests, permits Contentful framing and prevents
preview response caching. It applies the preview CSP contributor automatically;
**do not register that contributor globally** or disable `X-Frame-Options` globally.
Ensure MRT/CDN rules do not cache preview responses or ignore the authorization
query, then build and deploy the storefront.

### Configure Contentful and open preview

1. Open **Settings → Content preview → Create preview platform** and select your
   mapped content types.
2. Use the supplied route as the preview URL:

   ```text
   https://YOUR_STOREFRONT/contentful-preview?entryId={entry.sys.id}&cf_locale={locale}&cfpreview=YOUR_PREVIEW_ACCESS_SECRET
   ```

   Include your storefront's site/locale prefix if configured. Use the same space
   and environment as MRT. For Contentful EU, see [route customization](#supplied-preview-route).

3. Save the platform, open a mapped entry, and choose **Live preview**. Unpublished
   entries are supported by this route; the Page Designer picker still lists
   published entries.
4. Edit a field and let Contentful save. Confirm the preview refreshes. This is
   save-based refresh, rather than unsaved-keystroke updates.

For other environments, Contentful requires preview-platform setup in master and
matching content types there. See [Contentful preview setup and placeholders](https://www.contentful.com/developers/docs/tutorials/preview/content-preview/).

## Inspector support (optional)

Inspection is off by default. Enable **Enable inspector mode** under the selected
site's **Contentful → Configuration → Live Preview** section. The supplied route
reads the synchronized preference; allow MRT synchronization to finish, then fully
reload the preview.

The included renderers tag their displayed mapped fields. With inspection enabled,
Contentful forwards saves only for tagged entry IDs: untagged/empty entries or a
parent displaying only linked-entry fields may not refresh. Leave inspection off
unless your renderer coverage supports the entries you edit. Reload after changing
inspection mode.

Custom renderers tag **React prop names**, passing `component` so nested entries
and assets retain their own source identity:

```tsx
import type { ComponentType } from "@/components/region";
import { useContentfulInspector } from "@/extensions/contentful/lib/content-preview";

export default function Article({ heading, component }: { heading?: string; component?: ComponentType }) {
  const tags = useContentfulInspector(component);
  return <h2 {...tags("heading")}>{heading}</h2>;
}
```

Defaults without a source field are untagged. The supplied About Us card accepts
plain text for its description; use a compatible custom renderer for Contentful Rich Text documents.
Per-node Rich Text inspection is not provided. See [Contentful's inspector guide](https://www.contentful.com/developers/docs/tutorials/preview/inspector-mode/).

## Troubleshooting

| Symptom              | Check                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------- |
| 403                  | Preview token and matching access secret on MRT.                                       |
| 404                  | Entry ID, environment, storefront JSON mappings and deployed renderer.                 |
| Iframe refused       | Middleware ordering and final CSP/`X-Frame-Options` headers.                           |
| Saves do not refresh | Preview query retained, SDK loaded, inspection coverage and route revalidation policy. |

Verify document/data responses have `Cache-Control: private, no-store`. If the
storefront needs cookies inside the iframe, check browser restrictions and
`SameSite=None; Secure`. See [diagnostic logs](debugging.md#contentful-live-preview)
and [Contentful's iframe requirements](https://www.contentful.com/developers/docs/tutorials/preview/live-preview/).

## Customization

### Supplied preview route

Edit the copied
`src/extensions/contentful/routes/_empty.contentful-preview.tsx`
([CAP source](../package/storefront-next/src/extensions/contentful/routes/_empty.contentful-preview.tsx))
for layout, failure UI or a different URL. Inspector mode and editor origin are
controlled by the selected site's **Contentful → Configuration → Live Preview**
settings. **Contentful editor origin** is an optional HTTPS origin text field.
Blank selects the EU editor when either API host is its standard EU endpoint,
otherwise the US editor. A custom origin is used for both SDK messaging and the
preview-only framing policy, without a domain allowlist. Do not enter an API host
or storefront URL here. Settings are non-secret and synchronize through the MRT
Data Store; allow synchronization to finish and reload the preview document.

The supplied routes do not offer a parallel code-configuration override. Customers
needing behavior beyond these preferences can edit their route code. The low-level
React provider still accepts `inspector` and `targetOrigin` props for custom routes;
custom routes must keep those values aligned with their framing policy.

Preserve server authorization, request forwarding, no-store/no-index headers and
save revalidation. Change the filename and Contentful preview URL together if you
change the route path. Customize the extension module rather than adding a base
route with the same ID. Keep changes in version control; the overlay copy command
overwrites matching files.

Mount one provider per document. Reload when changing locale, origin or inspection
settings. The default route uses the existing chrome-free `_empty` layout.

### Preview within an existing storefront page

Complete [Setup](#setup) first. Add preview to the page that already hosts your
Contentful entry, preserving its other loader data, metadata, layout and failure
policy. An existing Contentful-driven page might have:

```tsx
export async function loader({ context }: LoaderFunctionArgs) {
  const content = await loadContentfulEntry({ entryId: "YOUR_ENTRY_ID", context });
  if (!content) throw new Response("Content unavailable", { status: 503 });
  return { content };
}

export default function HomePage() {
  const { content } = useLoaderData<typeof loader>();
  return <ContentfulContent data={content} component={{ id: "home-content" }} />;
}
```

Add server preview state, forward `request`, wrap the content, and retain the normal
revalidation policy outside preview:

```tsx
import { useLoaderData, type LoaderFunctionArgs, type ShouldRevalidateFunctionArgs } from "react-router";
import ContentfulContent from "@/components/contentful-content";
import { ContentPreviewProvider } from "@/components/content-preview-provider";
import { loadContentfulEntry } from "@/extensions/contentful/lib/load-entry.server";
import { getContentfulLocale } from "@/extensions/contentful/lib/locale.server";
import { authorizeContentPreview, getContentPreview } from "@/extensions/contentful/lib/content-preview.server";
import { CONTENT_PREVIEW_PARAM } from "@/extensions/contentful/lib/content-preview-types";
import { shouldRevalidate as homeShouldRevalidate } from "@/lib/revalidation/routes/home";

export async function loader({ request, context }: LoaderFunctionArgs) {
  authorizeContentPreview(request);
  const preview = getContentPreview(request, getContentfulLocale(context));
  const content = await loadContentfulEntry({
    entryId: "YOUR_ENTRY_ID",
    context,
    request,
  });
  if (!content) throw new Response("Content unavailable", { status: 503 });
  return { content, preview };
}

export function shouldRevalidate(args: ShouldRevalidateFunctionArgs) {
  // Refresh on saves and when entering/leaving preview.
  if (args.currentUrl.searchParams.has(CONTENT_PREVIEW_PARAM) || args.nextUrl.searchParams.has(CONTENT_PREVIEW_PARAM))
    return true;
  return homeShouldRevalidate(args);
}

export default function HomePage() {
  const { content, preview } = useLoaderData<typeof loader>();
  return (
    <ContentPreviewProvider preview={preview}>
      <ContentfulContent data={content} component={{ id: "home-content" }} />
    </ContentPreviewProvider>
  );
}
```

For another route, replace `homeShouldRevalidate` with its existing policy; if it
has none, return `args.defaultShouldRevalidate`. Replace an existing re-export
rather than adding a second `shouldRevalidate` export. Checking both URLs permits
save refreshes and restores published content when leaving preview.

#### Existing Page Designer page

Keep the existing page-fetch pipeline, adding preview state before it:

```tsx
export async function loader(args: LoaderFunctionArgs) {
  authorizeContentPreview(args.request);
  const preview = getContentPreview(args.request, getContentfulLocale(args.context));
  const page = fetchPageWithComponentData(args, { pageId: "homepage" });
  return { page, preview }; // Keep other existing loader data.
}
```

Wrap the existing regions once and use the same revalidation exception. For a
noncritical region:

```tsx
<ContentPreviewProvider preview={preview}>
  <Region page={page} regionId="main" />
</ContentPreviewProvider>
```

Keep your existing `fetchPageWithComponentData`/`Region` imports, critical-region
settings, fallbacks and page decorators. The CAP's Page Designer component already
forwards the request; no component changes are needed. Access to unpublished
Salesforce pages still requires BM's separate authoring token/mode.

#### Contentful preview URL for the existing page

Point the content type at the page that hosts its entry, including the actual
site/locale prefix, for example:

```text
https://YOUR_STOREFRONT/YOUR_SITE/en-US/?cf_locale={locale}&cfpreview=YOUR_PREVIEW_ACCESS_SECRET
```

Keep the page's existing entry selection or slug/path routing; do not replace it
with an arbitrary `entryId` query parameter. Retain the preview query during
navigation, or restrict navigation to this page. Each server request checks access;
SDK state alone does not maintain authorization. Exclude preview traffic from
shopper analytics or remove the secret parameter before recording URLs.
