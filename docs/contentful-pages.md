# Contentful-driven storefront pages

[Quick start](../README.md) · [Configuration](configuration.md) · [Model mappings](model-mappings.md)

For copy-ready examples of all three components, start with
[embedding entries, images and videos without Page Designer](storefront-components.md).
This guide expands the entry use case into complete pages and linked content.
For a shipped example with the storefront shell and unchanged contact form, see
the [About Us demonstration](contentful-demos.md#about-us). For editorial composition
combined with route-owned Commerce queries, see the [homepage demonstration](contentful-demos.md#homepage).

Use the same Contentful integration for a Page Designer component, a section in
an ordinary route, or the entire body of a route. A route selects an entry ID on
the server and renders its mapped React component through the shared entry helper.
The homepage demonstration additionally prepares Commerce data in its route; it
does not replace the ordinary shopper homepage. The CAP separately supplies an authorized
[preview extension route](live-preview.md#configure-contentful-and-open-preview).

## Server API

The installer copies this helper into the storefront:

```ts
import { loadContentfulEntry } from "@/extensions/contentful/lib/load-entry.server";

const content = await loadContentfulEntry({ entryId: "YOUR_ENTRY_ID", context });
```

`entryId` is a Contentful entry ID (1–128 letters, digits, underscores or hyphens).
`context` is the SFNext route loader's request context, used for synchronized site
preferences and request logging. The result is `ContentfulRenderData | null`:
`renderer`, JSON `props`, and optional mapped `regions`. It contains no credentials.

Call it only from a server loader. `ContentfulContent` accepts resolved `data`;
`<ContentfulContent contentfulEntry="id" />` does not load content. Do not call the
helper from a render function, effect or `clientLoader`, or pass credentials to React.

## Example: replace a homepage body

First follow the [installation and configuration](../README.md). Copy the overlay,
regenerate the registry, configure MRT credentials and storefront JSON mappings, and register
the image CSP contributor if your content uses images.

For a working content example, [provision the About Us demonstration](contentful-demos.md#about-us)
and use one of its published card entries. Retain the corresponding starter mapping
in your storefront JSON and copy the card's entry ID.

Adapt your existing homepage route module with the following React Router pattern.
Use the actual homepage file already registered by your storefront: filenames and
route registration differ between templates. This example replaces the route's
loader and page body. Merge any required existing loader work and preserve the
storefront's middleware, context setup, exports and route registration.

```tsx
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import ContentfulContent from "@/components/contentful-content";
import { loadContentfulEntry } from "@/extensions/contentful/lib/load-entry.server";

export async function loader({ context }: LoaderFunctionArgs) {
  const content = await loadContentfulEntry({
    entryId: "YOUR_PUBLISHED_ENTRY_ID",
    context,
  });

  // null can mean missing content, invalid mappings/configuration, unsupported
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
in your route using its existing metadata convention; the helper does not generate
titles, canonical URLs or HTTP cache headers. You can return a local fallback
instead of throwing, according to your storefront's error policy. Keep your route's
ErrorBoundary aligned with that policy.

Keep the `.server` import used exclusively by server loader code so the storefront
build can exclude credentials and server dependencies from browser bundles. No
Contentful entry-picker interaction or authored Page Designer page is required
for this route, but the generated renderer registry and storefront JSON mappings
are still used.

## Compose a page from linked entries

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
[register the mapping Vite plugin](configuration.md#register-mapping-validation),
then rebuild and deploy. The registered plugin validates structure and renderer registration on every fresh
development startup and build; restart development after edits. Include
every model needed by your content. Publish the parent and referenced entries and
use the parent ID in the route loader.

The supplied card accepts plain text for its description. For a different page layout, map to your own registered direct-prop component and
its actual regions. The [AI mapping skill](ai-model-mappings.md) can help discover
those contracts.

References use the same includes depth and bounded region expansion as Page
Designer content. Unavailable or unmapped linked entries are skipped. An unavailable,
unregistered or loader-dependent renderer makes the helper return null. Give each
embedded `ContentfulContent` instance a stable, unique `component.id`; generated
region occurrence IDs are scoped to that instance, separately from fetched data.

## Rendering, caching and verification

Both entry points fetch and map content on every loader call, relying on Contentful
Delivery CDN caching. There is no app-level content cache or stale fallback; exhausted
fetch retries return null. Site-preference caching and MRT/CDN page-response caching
remain separate; the route must choose its own response cache and failure policies. Review preview
and draft-content response caching before enabling preview on a deployed route.

In the consumer storefront, build/typecheck, confirm the entry renders in the
initial server response, and test hydration and client navigation. Verify linked
sections and unique identities when rendering multiple instances. Also test a
missing entry and invalid mapping against your route's failure policy, and inspect
browser bundles/network requests for accidental credential exposure. CAP unit and
schema checks do not verify a complete storefront deployment.

For authorized drafts, save-based refresh and inspector tags, see
[Contentful live preview](live-preview.md). Pass `request` to the shared loader for per-request preview.

For a before/after example of adding preview to an existing route, including
Page Designer regions and preserving revalidation policy, see
[preview within an existing storefront page](live-preview.md#preview-within-an-existing-storefront-page).
