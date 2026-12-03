# Add Live Preview to an Existing Page

[Live Preview setup](../live-preview.md#setup) · [Overlay](../storefront-next.md)

Complete [Setup](../live-preview.md#setup) first. Add preview to the page that already hosts your
Contentful entry, preserving its other loader data, metadata, layout, and failure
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
import {
  authorizeContentPreview,
  getContentPreview,
  getContentPreviewSettings,
} from "@/extensions/contentful/lib/content-preview.server";
import { CONTENT_PREVIEW_PARAM } from "@/extensions/contentful/lib/content-preview-types";
import { shouldRevalidate as homeShouldRevalidate } from "@/lib/revalidation/routes/home";

export async function loader({ request, context }: LoaderFunctionArgs) {
  authorizeContentPreview(request);
  const preview = getContentPreview(request, getContentfulLocale(context));
  const previewSettings = await getContentPreviewSettings(context);
  const content = await loadContentfulEntry({
    entryId: "YOUR_ENTRY_ID",
    context,
    request,
  });
  if (!content) throw new Response("Content unavailable", { status: 503 });
  return { content, preview, previewSettings };
}

export function shouldRevalidate(args: ShouldRevalidateFunctionArgs) {
  // Refresh on saves and when entering or leaving preview.
  if (args.currentUrl.searchParams.has(CONTENT_PREVIEW_PARAM) || args.nextUrl.searchParams.has(CONTENT_PREVIEW_PARAM))
    return true;
  return homeShouldRevalidate(args);
}

export default function HomePage() {
  const { content, preview, previewSettings } = useLoaderData<typeof loader>();
  return (
    <ContentPreviewProvider
      preview={preview}
      inspector={previewSettings.inspector}
      targetOrigin={previewSettings.editorOrigin}
    >
      <ContentfulContent data={content} component={{ id: "home-content" }} />
    </ContentPreviewProvider>
  );
}
```

For another route, replace `homeShouldRevalidate` with its existing policy. If it
has none, return `args.defaultShouldRevalidate`. Replace an existing re-export
rather than adding a second `shouldRevalidate` export. Checking both URLs permits
save refreshes and restores published content when leaving preview.

#### Existing Page Designer Page

Keep the existing page-fetch pipeline, adding preview state before it:

```tsx
export async function loader(args: LoaderFunctionArgs) {
  authorizeContentPreview(args.request);
  const preview = getContentPreview(args.request, getContentfulLocale(args.context));
  const previewSettings = await getContentPreviewSettings(args.context);
  const page = fetchPageWithComponentData(args, { pageId: "homepage" });
  return { page, preview, previewSettings }; // Keep other existing loader data.
}
```

Read `previewSettings` from the loader data, wrap the existing regions once, and
use the same revalidation exception. For a
noncritical region:

```tsx
<ContentPreviewProvider
  preview={preview}
  inspector={previewSettings.inspector}
  targetOrigin={previewSettings.editorOrigin}
>
  <Region page={page} regionId="main" />
</ContentPreviewProvider>
```

Keep your existing `fetchPageWithComponentData` and `Region` imports, critical-region
settings, fallbacks, and page decorators. The CAP's Page Designer component already
forwards the request; no component changes are needed. Access to unpublished
Salesforce pages still requires Business Manager's separate authoring token or mode.

#### Contentful Preview URL for the Existing Page

Point the content type at the page that hosts its entry, including the actual
site and locale prefix, for example:

```text
https://YOUR_STOREFRONT/YOUR_SITE/en-US/?cf_locale={locale}&cfpreview=YOUR_PREVIEW_ACCESS_SECRET
```

Keep the page's existing entry selection or slug or path routing. Do not replace it
with an arbitrary `entryId` query parameter. Retain the preview query during
navigation, or restrict navigation to this page. Each server request checks access;
SDK state alone does not maintain authorization. Exclude preview traffic from
shopper analytics or remove the secret parameter before recording URLs.
