# An Image in an Existing Page

[Overlay setup](../storefront-next.md) · [Loader contracts](../storefront-components.md)

Complete [overlay setup](../storefront-next.md), use published Contentful IDs, and
preserve your route's existing loader work, layout, and response policy.

The image uses Contentful's description or title as alternative text and generates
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
