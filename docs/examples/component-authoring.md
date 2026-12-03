# Author a Contentful Renderer

[Mapping reference](../model-mappings.md) · [Overlay setup](../storefront-next.md)

A Contentful renderer is a deployed Storefront Next React component with Page Designer
registration metadata. It accepts mapped JSON props directly and supports SSR and
hydration. Do not give it an independent server or client component loader.

Create a module such as `src/components/article/index.tsx`:

```tsx
import { Component } from "@/lib/decorators/component";
import { RegionDefinition } from "@/lib/decorators/region-definition";

@Component("article", { name: "Article", group: "Contentful" })
@RegionDefinition([])
export class ArticleMetadata {}

export interface ArticleProps {
  heading?: string | null;
  body?: string | null;
  className?: string;
}

export default function Article({ heading, body, className }: ArticleProps) {
  return (
    <section className={className}>
      {heading && <h2>{heading}</h2>}
      {body && <p>{body}</p>}
    </section>
  );
}
```

Regenerate the storefront registry and cartridge metadata and deploy. Confirm
`Contentful.article` appears in `src/lib/page-designer/static-registry.ts`.
For a Contentful type `article` with `title` (Short text) and `body` (Long text),
add this entry to the complete JSON object in
`src/extensions/contentful/config/model-mappings.json`:

```json
{
  "article": {
    "renderer": "Contentful.article",
    "fields": { "heading": "title", "body": "body" }
  }
}
```

[Register mapping validation](../storefront-next.md#register-mapping-validation), then
rebuild and deploy. Prop types must match the selected field values.
For referenced child components, declare the region in `@RegionDefinition`, accept
the injected `component` prop, and render
`<Region component={component} regionId="…" />`. See [regions](../model-mappings.md#regions).

### Live Preview and Editing Support

No extra component code is needed for save-based preview refresh. Complete the
[Live Preview setup](../live-preview.md#setup) and use the supplied preview route,
or wrap an existing page as described in [customization](existing-page-preview.md).

For optional click-to-edit inspection, accept the injected `component` prop and
tag displayed fields using their React prop names. Keep the metadata and
`ArticleProps` above, and replace the renderer function with:

```tsx
import type { ComponentType } from "@/components/region";
import { useContentfulInspector } from "@/extensions/contentful/lib/content-preview";

type PreviewArticleProps = ArticleProps & { component?: ComponentType };

export default function Article({ heading, body, className, component }: PreviewArticleProps) {
  const tags = useContentfulInspector(component);
  return (
    <section className={className}>
      {heading && <h2 {...tags("heading")}>{heading}</h2>}
      {body && <p {...tags("body")}>{body}</p>}
    </section>
  );
}
```

Enable inspector mode in Business Manager after verifying tagging coverage. See
[optional Inspector support](../live-preview.md#inspector-support-optional).
Editing updates the source fields in Contentful. Page Designer selects the outer
Contentful entry; generated descendants remain read-only there.
`@AttributeDefinition` is needed only for props independently edited in Page
Designer, not for props populated through Contentful mappings. If the same renderer
is also placed directly in Page Designer, define those attributes separately.
