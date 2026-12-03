# Contentful Live Preview

[Overview](../README.md) · [Overlay](storefront-next.md) · [Existing Page Example](examples/existing-page-preview.md)

Live Preview displays draft Contentful entries with your storefront's React
components. The supplied `/contentful-preview` route refreshes after Contentful
saves. Optional inspector tags let authors navigate from rendered fields to their
source content. Ordinary storefront requests continue to use published content.

## Setup

Complete the [README quick start](../README.md#quick-start),
[overlay registration](storefront-next.md#configuration) and
[model mappings](model-mappings.md) before configuring preview.

### Configure Managed Runtime

Set these private variables locally and in the deployed Managed Runtime (MRT) environment:

```dotenv
CONTENTFUL_CDA_TOKEN=YOUR_DELIVERY_TOKEN
CONTENTFUL_PREVIEW_TOKEN=YOUR_CONTENT_PREVIEW_API_TOKEN
CONTENTFUL_PREVIEW_SECRET=YOUR_RANDOM_PREVIEW_ACCESS_SECRET
```

Use a Preview API token. There's no Delivery token fallback for drafts. Generate a separate access secret, for example with `openssl rand -hex 32`. Business Manager (BM) doesn't accept or store this secret. A local `.env` file doesn't configure deployed MRT.

Use the same space and environment as the site's BM connection. Preview uses
`cf_locale` when provided, otherwise the active storefront locale.

> [!NOTE]
> The access secret goes in the preview URL. Restrict access to that URL and remove
> `cfpreview` from logs and analytics. Never put Contentful API tokens in URLs.
> Rotate the MRT secret and Contentful URLs together.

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
of preview responses. Keep preview HTML and data uncached in MRT and CDN rules. Don't register the preview CSP contributor globally or disable `X-Frame-Options` globally.
Build and redeploy the storefront.

### Configure Contentful and Open Preview

1. Open **Settings > Content preview > Create preview platform** and select the
   mapped content types.
2. Set the preview URL:

   ```text
   https://my-storefront.com/MarketStreet/en-US/contentful-preview?entryId={entry.sys.id}&cf_locale={locale}&cfpreview=YOUR_PREVIEW_ACCESS_SECRET
   ```

   Replace the domain and `MarketStreet/en-US` with your storefront's actual domain and site and locale prefix. Omit the prefix if you don't use one. The secret must match the MRT `CONTENTFUL_PREVIEW_SECRET`.

3. Save, open a mapped entry, and select **Live preview**. Edit a field and confirm
   that saving refreshes the preview. Updates for unsaved keystrokes aren't supported.

See [Contentful preview setup](https://www.contentful.com/developers/docs/tutorials/preview/content-preview/)
for platform configuration, placeholders, and setup in non-master environments.

## Business Manager Settings

Select the site and open **Contentful > Configuration > Live Preview**:

- **Enable inspector mode**: Off by default. Enable it after verifying the
  [tagging coverage](#inspector-support-optional) of your renderers.
- **Contentful editor origin**: Optional HTTPS origin without credentials, path,
  query, or fragment. If blank, the EU editor is selected when either configured API host is its standard EU endpoint. Otherwise, the US editor is selected. Custom editor origins apply to SDK communication and preview framing. Don't enter an API host or storefront URL.

Settings are independent per site. Allow up to five minutes for synchronization, and then fully reload preview. These settings don't replace draft-access credentials.

## Inspector Support (Optional)

The included renderers tag mapped fields. Custom renderers use
`useContentfulInspector(component)` with React prop names. See the [renderer example](examples/component-authoring.md#live-preview-and-editing-support).
Pass the injected `component` prop so nested entries and assets retain their source identity.

With inspection enabled, Contentful forwards save events only for tagged entry
IDs. Untagged entries or parents displaying only linked fields may not refresh.
Defaults without source fields are untagged. Per-node Rich Text inspection isn't provided. Leave inspection off when coverage is incomplete.

## Customization

### Supplied Preview Route

Edit `src/extensions/contentful/routes/_empty.contentful-preview.tsx` for layout, failure UI, or a different URL. Keep the route path and Contentful URL aligned.
Preserve authorization, request forwarding, `no-store` and `no-index` headers, and save
revalidation. Mount one provider per document, and reload when you change the locale, origin, or inspection. Overlay updates overwrite matching files.

Custom routes can pass `inspector` and `targetOrigin` to `ContentPreviewProvider`. Keep the origin aligned with the framing policy.

### Preview Within an Existing Storefront Page

Follow the [existing-page example](examples/existing-page-preview.md) to add preview
to a route or Page Designer page while preserving its layout and loader behavior.

### Demonstration Previews

Shopper demo routes remain published-only. Use the authorized preview route for
drafts. The generic route previews homepage editorial sections but shows unavailable
messages for Commerce sections unless you extend it to fetch their Commerce data.
Inspector targets cover metadata, headings, and selected card and slide fields. Nested fields may share a target.

## Troubleshooting

| Symptom             | Check                                                                      |
| ------------------- | -------------------------------------------------------------------------- |
| 403                 | Missing or mismatched MRT access secret.                                   |
| 404                 | Entry ID, Preview API token, environment, mappings, and deployed renderer. |
| Iframe refused      | Middleware order and final CSP/`X-Frame-Options` headers.                  |
| Saves don't refresh | Preview query retained, SDK loaded, tagging, and revalidation.             |

Verify that document and data responses have `Cache-Control: private, no-store`.
Cookies inside the iframe may require `SameSite=None; Secure` and remain subject to browser restrictions. See [diagnostic logs](debugging.md#diagnostic-reference)
and [Contentful iframe requirements](https://www.contentful.com/developers/docs/tutorials/preview/live-preview/).
