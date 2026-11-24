# Use Contentful components without Page Designer

[Quick start](../README.md) · [Configuration](configuration.md) · [Contentful-driven pages](contentful-pages.md) · [Video settings](contentful-video.md)

Embed **Contentful Content**, **Contentful Image**, or **Contentful Video** directly
in your storefront's React markup. No authored Page Designer page, region, or picker
selection is required. Load data in your route's server loader, then pass it to the
component through `data`.

| Component           | Server helper                                      | Selection                           | Returned data                                                                 |
| ------------------- | -------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------- |
| `ContentfulContent` | `loadContentfulEntry` from `lib/load-entry.server` | `entryId`                           | Mapped renderer data, including optional linked-entry regions                 |
| `ContentfulImage`   | `loadContentfulImage` from `lib/load-image.server` | `assetId`                           | Image URL, alternative text, dimensions and optional file metadata            |
| `ContentfulVideo`   | `loadContentfulVideo` from `lib/load-video.server` | `assetId`, optional `posterAssetId` | Video URL/MIME/label, optional poster URL and the request locale for captions |

All import paths begin with `@/extensions/contentful/`. Each helper accepts the
SFNext loader's `context` and returns the component's complete data or `null`.
Entries require a deployed renderer and storefront model mapping. Images and
videos select published assets directly, without wrapper entries or mappings.

## Before using the examples

Follow [installation and configuration](../README.md), including copying the full
storefront overlay, setting the private MRT Delivery token, and keeping the
site-context/data-store middleware enabled. Connection settings and the content
locale come from the current site's request context. Register the supplied
[image/video CSP contributor](configuration.md#allow-contentful-images).
BM Content Picker permission is needed only for the authoring pickers; embedding
these components directly does not require an author to make a picker selection.

Adapt an existing route in your storefront. These are complete React Router
examples for the route's loader and body; preserve your route registration,
middleware, other loader work, layout, metadata and failure policy when integrating
them. Use real published Contentful IDs in place of the example placeholders.

## Use case: an image in an existing page

This is the smallest integration: one asset ID, one helper call, one React element.
The image uses Contentful's description/title as alternative text and generates
responsive image sources where supported. Use `altText` to override the description,
or `decorative` for an image that adds no information.

```tsx
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import ContentfulImage from "@/components/contentful-image";
import { loadContentfulImage } from "@/extensions/contentful/lib/load-image.server";

export async function loader({ context }: LoaderFunctionArgs) {
  const image = await loadContentfulImage({ assetId: "YOUR_IMAGE_ID", context });
  return { image };
}

export default function ImagePage() {
  const { image } = useLoaderData<typeof loader>();
  return <ContentfulImage data={image} />;
}
```

The helper's result can also be passed through your own layout components. It
contains no credentials and does not require a Page Designer component object.

## Use case: a video with an optional poster

Supply the poster's image asset ID to the same helper. The returned data includes
the poster URL and the request locale for captions without an explicit language.
Omit `posterAssetId` when the browser should use the video's own frame.

```tsx
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import ContentfulVideo from "@/components/contentful-video";
import { loadContentfulVideo } from "@/extensions/contentful/lib/load-video.server";

export async function loader({ context }: LoaderFunctionArgs) {
  const video = await loadContentfulVideo({
    assetId: "YOUR_VIDEO_ID",
    posterAssetId: "YOUR_POSTER_IMAGE_ID",
    context,
  });
  return { video };
}

export default function VideoPage() {
  const { video } = useLoaderData<typeof loader>();
  return <ContentfulVideo data={video} preload="auto" />;
}
```

Use `videoLabel`, `muted`, `loop`, `autoPlay`, `preload`, `captionsUrl` and
`captionsLanguage` as ordinary React props. Native controls and inline playback
remain enabled. [Video settings](contentful-video.md#playback-settings) explain
browser codec support, muted autoplay and WebVTT/CORS requirements.
An unavailable optional poster does not suppress a valid video.

## Use case: a mapped content section in your own layout

Publish an entry, such as a card from the [About Us demo](contentful-demos.md#about-us), and configure its
[model mapping](model-mappings.md). The helper fetches the entry, maps its fields,
and prepares its registered renderer. The route controls where that renderer appears.

```tsx
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import ContentfulContent from "@/components/contentful-content";
import { loadContentfulEntry } from "@/extensions/contentful/lib/load-entry.server";

export async function loader({ context }: LoaderFunctionArgs) {
  const content = await loadContentfulEntry({ entryId: "YOUR_ENTRY_ID", context });
  return { content };
}

export default function ContentPage() {
  const { content } = useLoaderData<typeof loader>();
  return (
    <main>
      <ContentfulContent data={content} component={{ id: "route-content-section" }} />
    </main>
  );
}
```

Give every embedded content instance a stable, unique `component.id`, particularly
when its mapping renders linked-entry regions. This is an identity for your React
placement; it does not create an authored Page Designer component.
The generated renderer registry is still required. For a whole-page layout and
linked-entry examples, see [Contentful-driven storefront pages](contentful-pages.md).

## Use case: load all three together

The helpers can run in parallel within one ordinary route loader:

```tsx
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import ContentfulContent from "@/components/contentful-content";
import ContentfulImage from "@/components/contentful-image";
import ContentfulVideo from "@/components/contentful-video";
import { loadContentfulEntry } from "@/extensions/contentful/lib/load-entry.server";
import { loadContentfulImage } from "@/extensions/contentful/lib/load-image.server";
import { loadContentfulVideo } from "@/extensions/contentful/lib/load-video.server";

export async function loader({ context }: LoaderFunctionArgs) {
  const [content, image, video] = await Promise.all([
    loadContentfulEntry({ entryId: "YOUR_ENTRY_ID", context }),
    loadContentfulImage({ assetId: "YOUR_IMAGE_ID", context }),
    loadContentfulVideo({ assetId: "YOUR_VIDEO_ID", context }),
  ]);
  return { content, image, video };
}

export default function CampaignPage() {
  const { content, image, video } = useLoaderData<typeof loader>();
  return (
    <main>
      <ContentfulImage data={image} />
      <ContentfulContent data={content} component={{ id: "campaign-content" }} />
      <ContentfulVideo data={video} />
    </main>
  );
}
```

## Loading and failure behavior

Direct routes supply string IDs to the helpers.
Passing an ID as a React prop alone does not load data. Keep `.server` imports
exclusively in server loader code so credentials and server dependencies are
excluded from browser bundles. Do not call these helpers from effects or a
`clientLoader`.

All three React components render nothing for `null` data. Routes can instead
render a local fallback or choose a response status. A `null` result can mean an
invalid ID/configuration, an unavailable resource, or an upstream failure; it does
not establish a Contentful 404. Entry loading additionally checks mapping and
renderer eligibility. Optional poster failures are isolated from video availability.

Entry helpers accept an optional `request` for [authorized preview](live-preview.md).
Images and videos remain published-only. Preview authorization errors can propagate
from the entry helper; passing `request` does not grant access by itself.
Every helper fetches on each call, relying on Contentful's CDN; this integration
adds no content cache. Routes own their HTML/data response cache policy.

Before deployment, build/typecheck the consumer storefront and verify initial SSR,
hydration and client navigation. Test unavailable assets, missing mappings and your
route's fallbacks. Repository tests use mocked Contentful and SFNext APIs and do
not establish deployed credentials, CSP or live connectivity.
