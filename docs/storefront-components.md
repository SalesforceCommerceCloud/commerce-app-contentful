# Use Contentful Components without Page Designer

[Quick start](../README.md) · [Commerce App](commerce-app.md) · [Contentful-driven pages](examples/contentful-pages.md) · [Video settings](contentful-video.md)

Embed **Contentful Content**, **Contentful Image**, or **Contentful Video** directly
in your storefront's React markup. Load data in your route's server loader and pass it through `data`.
You don't need a Page Designer selection.

| Component           | Server helper                                      | Selection                           | Returned data                                                                         |
| ------------------- | -------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------- |
| `ContentfulContent` | `loadContentfulEntry` from `lib/load-entry.server` | `entryId`                           | Mapped renderer data, including optional linked-entry regions                         |
| `ContentfulImage`   | `loadContentfulImage` from `lib/load-image.server` | `assetId`                           | Image URL, alternative text, dimensions, and optional file metadata                   |
| `ContentfulVideo`   | `loadContentfulVideo` from `lib/load-video.server` | `assetId`, optional `posterAssetId` | Video URL, MIME type, label, optional poster URL, and the request locale for captions |

All import paths begin with `@/extensions/contentful/`. Each helper accepts the
Storefront Next loader's `context` and returns the component's complete data or `null`.
Entries require a deployed renderer and storefront model mapping. Images and
videos select published assets directly, without wrapper entries or mappings.

Complete [overlay setup](storefront-next.md) before using these helpers.
The Business Manager Content Picker permission is needed only for authoring pickers. Direct route
embedding doesn't require a picker selection.

## Usage Examples

- [Image in an existing page](examples/image.md)
- [Video with a poster](examples/video.md)
- [Mapped content section](examples/content.md)
- [Combined campaign page](examples/campaign.md)

## Loading and Failure Behavior

Direct routes supply string IDs to the helpers. An ID is 1–128 letters, digits,
underscores, or hyphens. Passing an ID as a React prop alone doesn't load data.
Keep `.server` imports only in server loader code. This keeps credentials and
server dependencies out of browser bundles. Don't call these helpers from effects
or a `clientLoader`.

All three React components render nothing for `null` data. Routes can instead
render a local fallback or choose a response status. A `null` result can mean an
invalid ID or configuration, an unavailable resource, or an upstream failure. It doesn't
establish a Contentful 404 error. Entries also require a valid mapping and supported renderer.

Entry helpers accept an optional `request` for [authorized preview](live-preview.md).
Images and videos remain published-only. Preview authorization errors can propagate
from the entry helper. Passing `request` doesn't grant access by itself.
Every helper fetches on each call and relies on Contentful's CDN. This integration
adds no content cache. Routes own their HTML and data response cache policy.
