# Configure Contentful model mappings

[Configuration](configuration.md) · [Demonstrations](contentful-demos.md) · [Troubleshooting](debugging.md)

Edit `src/extensions/contentful/config/model-mappings.json` in your SFNext
repository. Keep mappings server-only. Business Manager does not configure or
validate them.

A mapping connects a Contentful content type to a deployed SFNext React component.
It defines which entry fields become component props and which references render
as child components.

For a renderer metadata/props example and optional preview inspection, see
[Component authoring](#component-authoring).

## Generate mappings with AI

The [repository-owned mapping skill](ai-model-mappings.md) can query live Contentful
model definitions and inspect your storefront registry, component source and props
to generate mapping JSON and a compatibility report. Provide the storefront path, complete skill folder
and read-only API access; review the generated mappings before applying them.

## Configure mappings

1. Deploy and register the target React components in your SFNext storefront.
   Targets must accept mapped props directly; components with their own server or
   client loaders are unsupported. Use the full registered ID (`group.componentId`),
   as listed in your storefront's `src/lib/page-designer/static-registry.ts`.
   `Content.contentfulContent` cannot be a target.
2. Create or identify the Contentful content types and fields. Use their API IDs,
   rather than display names, in the mapping. Match field values to the prop types
   expected by your components.
3. Edit the JSON object in `src/extensions/contentful/config/model-mappings.json`,
   keyed by content type API ID, including every referenced model you need.
4. [Register the supplied Vite plugin](configuration.md#register-mapping-validation)
   in the consumer storefront. With `contentfulMappings()` added to the existing
   plugins, every fresh Vite development startup and build validates the JSON
   structure and renderer registration against SFNext's generated registry. Restart development after mapping edits; live validation is not provided.
   This does not check Contentful schemas, renderer loader eligibility, prop compatibility or
   deployment. Build/typecheck and deploy the storefront, publish entries and
   references, then select an entry in Page Designer and verify rendering.

The copied file contains [starter mappings](../package/storefront-next/src/extensions/contentful/config/model-mappings.json).
There is no implicit default configuration: `{}` disables all models. Every mapping
change requires a rebuild and deployment. The copy helper overwrites the entire
overlay, including this file; restore custom mappings from version control after
each copy and before validation/rebuilding.

## Supported options

| Option     | Required | Value / default                                                                                                                                                  |
| ---------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderer` | Yes      | Full registered React component ID.                                                                                                                              |
| `fields`   | No       | Object mapping **React prop name → Contentful field path**. Defaults to `{}`.                                                                                    |
| `defaults` | No       | Object containing literal JSON prop values. Defaults to `{}`.                                                                                                    |
| `regions`  | No       | Object mapping **component region ID → Contentful field path** containing an Entry reference or ordered Entry reference array. Omitted or `{}` adds no children. |

Unknown options are rejected. Props are mapped only when explicitly configured;
there are no implicit same-name field mappings.

## Field paths and values

Paths start at the selected entry's `fields`. Use dot-separated property names;
linked Entry/Asset fields and numeric array indexes are supported. For an asset's
URL or description, select `image.fields.file.url` or `image.fields.description`.
For a specific array item, use an index such as `items.0.fields.heading`.
Wildcards and expressions are unsupported.

Mapped values may be any JSON value, including objects and arrays. Your component
must support the selected shape. Objects pass through unchanged; links inside a
selected object are not automatically expanded. Selecting a reference itself
passes its Link object; traverse its fields to obtain linked values, or use
`regions` to render it as a child component.

Mapped values override `defaults` when present. A missing field, unresolved link
or intermediate null leaves the default intact; an explicit null at the selected
leaf overrides it. Values are not transformed: asset URLs may be protocol-relative,
and alternative text must be mapped from a reliable field. Contentful Rich Text
requires a renderer that accepts its document object.

Reserved React/framework props, event handlers, executable imports and raw HTML
injection props cannot be configured.

## Regions

Use `regions` to render referenced entries inside a component's named regions.
The target component must declare each region and render it using SFNext's `Region`
component; a mapping alone does not create a layout slot.

A region source must contain a single Entry reference or an array of Entry
references. Each referenced content type needs its own mapping. Array order is
preserved, and child mappings may themselves configure regions. Assets belong in
prop mappings. Missing, null or empty reference fields add no children; unavailable
or unmapped references are skipped.

Select the outer entry in Page Designer. Edit referenced content and its order in
Contentful; descendants are not individually editable in Page Designer. Both the
parent and children render server-side from mapped props. Child components with
independent loaders remain unsupported.

**Contentful Reference Depth** (`contentfulReferenceDepth`) controls the linked
resources retrieved from Contentful: default `3`, integer range `0`–`10`. Zero
omits linked resources. Publish referenced content and set sufficient depth for
your paths and regions. Cross-space references are unsupported. Region rendering
is separately bounded to eight reference edges and 100 entry occurrences; cyclic
branches are skipped.

## Mapping limits

Per model, `fields` and `defaults` each support up to 100 props; `regions` supports 20 paths.
Paths have at most 16 segments and 2,048 characters, using alphanumeric, underscore
or hyphen names; prototype keys are prohibited. Literal defaults allow JSON
objects/arrays up to eight levels deep.

See [configuration](configuration.md) for connection settings and deployment, and
the [shipped mapping configuration](../package/storefront-next/src/extensions/contentful/config/model-mappings.json) for starter JSON.

## Component authoring

A Contentful renderer is a deployed SFNext React component with Page Designer
registration metadata. It accepts mapped JSON props directly and supports SSR and
hydration; do not give it an independent server or client component loader.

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

Regenerate the storefront registry/cartridge metadata and deploy. Confirm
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

[Register mapping validation](configuration.md#register-mapping-validation), then
rebuild and deploy. Prop types must match the selected field values.
For referenced child components, declare the region in `@RegionDefinition`, accept
the injected `component` prop, and render
`<Region component={component} regionId="…" />`. See [regions](#regions).

### Live Preview and editing support

No extra component code is needed for save-based preview refresh. Complete the
[Live Preview setup](live-preview.md#setup) and use the supplied preview route,
or wrap an existing page as described in [customization](live-preview.md#preview-within-an-existing-storefront-page).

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

Enable inspector mode in BM after verifying tagging coverage; see
[optional Inspector support](live-preview.md#inspector-support-optional).
Editing updates the source fields in Contentful. Page Designer selects the outer
Contentful entry; generated descendants remain read-only there.
`@AttributeDefinition` is needed only for props independently edited in Page
Designer, not for props populated through Contentful mappings. If the same renderer
is also placed directly in Page Designer, define those attributes separately.
