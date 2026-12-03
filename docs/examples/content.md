# A Mapped Content Section in Your Own Layout

[Overlay setup](../storefront-next.md) · [Loader contracts](../storefront-components.md)

Complete [overlay setup](../storefront-next.md), use published Contentful IDs, and
preserve your route's existing loader work, layout, and response policy.

Publish an entry, such as a card from the [About Us demo](about-us.md#about-us), and configure its
[model mapping](../model-mappings.md). The route controls where the mapped renderer appears.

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
when its mapping renders linked-entry regions. This identifies the placement in your route.
The generated renderer registry is still required. For a whole-page layout and
linked-entry examples, see [Contentful-driven storefront pages](contentful-pages.md).
