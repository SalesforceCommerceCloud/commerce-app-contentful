# Contentful-Driven Storefront Pages

[Quick start](../../README.md) · [Contentful Integration Commerce App](../commerce-app.md) · [Model mappings](../model-mappings.md)

For copy-ready examples of all three components, start with
[embedding entries, images, and videos without Page Designer](../storefront-components.md).
This guide expands the entry use case into complete pages and linked content.
For a shipped example with the storefront shell and unchanged contact form, see
the [About Us demonstration](about-us.md#about-us). For editorial composition
combined with route-owned Commerce API queries, see the [homepage demonstration](homepage.md#homepage).

Use the same Contentful integration for a Page Designer component, a section in
an ordinary route, or the entire body of a route. A route selects an entry ID on
the server and renders its mapped React component through the shared entry helper.
The homepage demonstration additionally prepares Commerce data in its route. It
does not replace the ordinary shopper homepage. The CAP separately supplies an authorized
[preview extension route](../live-preview.md#configure-contentful-and-open-preview).

## Example: Replace a Homepage Body

Complete [installation and configuration](../../README.md) first.

For a working content example, [provision the About Us demonstration](about-us.md#about-us)
and use one of its published card entries. Retain the corresponding starter mapping
in your storefront JSON and copy the card's entry ID.

Adapt your existing homepage route module with the following React Router pattern.
Use the actual homepage file already registered by your storefront: filenames and
route registration differ between templates. This example replaces the route's
loader and page body. Merge any required existing loader work and preserve the
storefront's middleware, context setup, exports, and route registration.

```tsx
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import ContentfulContent from "@/components/contentful-content";
import { loadContentfulEntry } from "@/extensions/contentful/lib/load-entry.server";

export async function loader({ context }: LoaderFunctionArgs) {
  const content = await loadContentfulEntry({
    entryId: "YOUR_PUBLISHED_ENTRY_ID",
    context,
  });

  // null can mean missing content, invalid mappings or configuration, unsupported
  // renderers or upstream failure. It does not establish a Contentful 404.
  if (!content) {
    throw new Response("Page content is temporarily unavailable", {
      status: 503,
    });
  }

  return { content };
}

export default function HomePage() {
  const { content } = useLoaderData<typeof loader>();
  return <ContentfulContent data={content} component={{ id: "home-contentful-page" }} />;
}
```

The surrounding application layout (for example, navigation and footer) still
applies. The entry supplies the route's page body. Preserve or define page metadata
in your route using its existing metadata convention. The helper does not generate
titles, canonical URLs, or HTTP cache headers. You can return a local fallback
instead of throwing, according to your storefront's error policy. Keep your route's
ErrorBoundary aligned with that policy.

## Compose a Page from Linked Entries

A single mapped renderer can implement a complete page layout. It must already
be deployed and registered, accept mapped props directly, and have no component
loaders. If it declares and renders regions, linked entries can fill those regions
through the existing `regions` mapping. Contentful controls content and ordering;
React implements the layout.

For example, the supplied `Contentful.aboutUsGrid` renderer exposes `left` and
`right` regions. A grid entry references one card in each field; each card has its
own mapping. The following subset renders the two-column section:

```json
{
  "sfnextDemoAboutUsGrid": {
    "renderer": "Contentful.aboutUsGrid",
    "fields": { "internalName": "internalName" },
    "regions": { "left": "left", "right": "right" }
  },
  "sfnextDemoAboutUsCard": {
    "renderer": "Contentful.aboutUsCard",
    "fields": { "title": "title", "description": "description" }
  }
}
```

Merge these models into
`src/extensions/contentful/config/model-mappings.json`, preserving unrelated mappings,
[register the mapping Vite plugin](../storefront-next.md#register-mapping-validation),
then rebuild and deploy. Publish the parent and all referenced entries and use
the parent ID in the route loader.

The supplied card accepts plain text for its description. For a different page layout, map to your own registered direct-prop component and
its actual regions. The [AI mapping skill](../ai-model-mappings.md) can help discover
those contracts.

Follow the [reference depth and region limits](../model-mappings.md#regions). Give
each embedded `ContentfulContent` instance a stable, unique `component.id`.

## Caching and Preview

Follow the [shared loading and failure behavior](../storefront-components.md#loading-and-failure-behavior).
Your route owns page metadata, response caching, and failure policy. Build and typecheck
the storefront and verify SSR, hydration, navigation, and linked sections before deployment.

For authorized drafts, save-based refresh, and inspector tags, see
[Contentful live preview](../live-preview.md). Pass `request` to the shared loader for
per-request preview, and protect draft HTML and data from caching. See
[preview within an existing storefront page](existing-page-preview.md)
for route and Page Designer examples.
