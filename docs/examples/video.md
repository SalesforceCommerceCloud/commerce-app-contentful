# A Video with an Optional Poster

[Overlay setup](../storefront-next.md) · [Loader contracts](../storefront-components.md)

Complete [overlay setup](../storefront-next.md), use published Contentful IDs, and
preserve your route's existing loader work, layout, and response policy.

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

Use `videoLabel`, `muted`, `loop`, `autoPlay`, `preload`, `captionsUrl`, and
`captionsLanguage` as ordinary React props. Native controls and inline playback
remain enabled. [Video settings](../contentful-video.md#playback-settings) explain
browser codec support, muted autoplay, and WebVTT and Cross-Origin Resource Sharing (CORS) requirements.
An unavailable optional poster does not suppress a valid video.
