# Load All Three Together

[Overlay setup](../storefront-next.md) · [Loader contracts](../storefront-components.md)

Complete [overlay setup](../storefront-next.md), use published Contentful IDs, and
preserve your route's existing loader work, layout, and response policy.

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
