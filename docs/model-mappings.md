# Configure Contentful Model Mappings

[Commerce App](commerce-app.md) · [Demonstrations](contentful-demos.md) · [Troubleshooting](debugging.md)

The mappings that transform Contentful entries into storefront React component instances are managed within the storefront by the `src/extensions/contentful/config/model-mappings.json` file. The mappings specify not only which Contentful models map to which components, but also the way data from the model is projected onto each component property or region.

For a renderer metadata/props example and optional preview inspection, see
[Component authoring](examples/component-authoring.md).

## Configuration

1. Register and deploy React components that accept mapped props directly, without
   independent loaders. Use their full generated IDs (`group.componentId`).
   `Content.contentfulContent` cannot be a mapping target.
2. Edit `src/extensions/contentful/config/model-mappings.json`, keyed by Contentful
   content type API ID. Include all referenced types.
3. [Register validation](storefront-next.md#register-mapping-validation), restart
   development after edits, then rebuild/deploy and publish the content.

Use the [mapping skill](ai-model-mappings.md) for assistance or see the
[renderer example](examples/component-authoring.md). The shipped JSON includes
[starter mappings](../package/storefront-next/src/extensions/contentful/config/model-mappings.json).

## Supported Options

| Option     | Required | Value / default                                                                                                                                                  |
| ---------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderer` | Yes      | Full registered React component ID.                                                                                                                              |
| `fields`   | No       | Object mapping **React prop name → Contentful field path**. Defaults to `{}`.                                                                                    |
| `defaults` | No       | Object containing literal JSON prop values. Defaults to `{}`.                                                                                                    |
| `regions`  | No       | Object mapping **component region ID → Contentful field path** containing an Entry reference or ordered Entry reference array. Omitted or `{}` adds no children. |

Unknown options are rejected. Props are mapped only when explicitly configured;
there are no implicit same-name field mappings.

## Field Paths and Values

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

Reserved React/framework props, event handlers, executable imports, and raw HTML
injection props cannot be configured.

## Regions

Use `regions` to render referenced entries inside a component's named regions.
The target component must declare each region and render it using Storefront Next's `Region`
component; a mapping alone does not create a layout slot.

A region source must contain a single Entry reference or an array of Entry
references. Each referenced content type needs its own mapping. Array order is
preserved, and child mappings may themselves configure regions. Assets belong in
prop mappings. Missing, null, or empty reference fields add no children; unavailable
or unmapped references are skipped.

Select the outer entry in Page Designer; edit child content and ordering in
Contentful. Descendants are not individually editable in Page Designer.

**Contentful Reference Depth** (`contentfulReferenceDepth`) controls the linked
resources retrieved from Contentful: default `3`, integer range `0`–`10`. Zero
omits linked resources. Publish referenced content and set sufficient depth for
your paths and regions. Cross-space references are unsupported. Region rendering
is separately bounded to eight reference edges and 100 entry occurrences; cyclic
branches are skipped.

## Mapping Limits

Per model, `fields` and `defaults` each support up to 100 props; `regions` supports 20 paths.
Paths have at most 16 segments and 2,048 characters, using alphanumeric, underscore,
or hyphen names; prototype keys are prohibited. Literal defaults allow JSON
objects/arrays up to eight levels deep.

## Component Authoring

See the [renderer authoring example](examples/component-authoring.md) for a complete
React component, mapping, and optional inspector support.
