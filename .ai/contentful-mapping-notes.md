# Mapping implementation notes

[Architecture](architecture.md) · [Consumer contract](../docs/model-mappings.md) ·
[Included model reference](../docs/included-content-models.md)

Paths below are relative to `package/storefront-next/src/` unless otherwise stated.
Keep runtime details here; the consumer mapping guide describes configuration.

## Component resolution and rendering

`extensions/contentful/lib/props.ts` produces `{ renderer, props }`,
with a serializable `regions` tree when configured. The shared `load-entry.server.ts` helper (used by route loaders and
the Page Designer adapter) imports the root through the undecorated Contentful registry and descendants
through the native storefront Region registry. Both use SFNext's generated static
importer table; there is no Contentful renderer allowlist.

`component-tree.ts` binds synthetic occurrence IDs to the authored
owner separately from fetched data. `EmbeddedSubtreeProvider` preserves the outer Page
Designer identity and suppresses editing of Contentful descendants. Consumer
SDKs must provide that API. Native Region consumes pre-collected component-data
promises; it does not invoke loaders for these newly generated children. The
selected-entry loader therefore rejects targets with server/client loaders.

## Validation and response handling

The canonical storefront `mappings.ts` parser validates structural configuration.
`model-mappings.server.ts` exclusively imports `config/model-mappings.json`; ECOM
has no mapping parser or validator. The mapping skill executes the installed
storefront parser using its TypeScript dependency. The supplied `vite-plugins/contentful-mappings.ts`
requires explicit `contentfulMappings()` registration in consumer Vite plugins. It
reads JSON using the resolved Vite root and the same pure parser at every fresh
development startup/build; there is no live watcher. The server-only wrapper
retains runtime parsing. The plugin also validates generated renderer registration. Parser acceptance or a
BM health check does not establish renderer prop/loader/deployment compatibility.
The server loader checks renderer eligibility before rendering. Mapping, renderer or prop errors produce safe diagnostics
and can suppress selected content; unavailable or unmapped region references are
skipped individually.

Field traversal uses own properties only. Intermediate Asset/Entry links resolve
from returned includes/items; already-resolved objects also work. Terminal objects
and arrays pass through unchanged, including embedded Link objects. No recursive
inlining, per-reference requests or client-side Contentful fetches are performed.
Cross-space ResourceLinks are not resolved. Cyclic/non-JSON prop values are rejected.

MRT reads mapping JSON from the source overlay and reference depth through
`getSitePreferencesLazy`. There is no mapping fallback; `{}` disables all models.
There are no aggregate model-count or serialized-size limits, while structural
path/default/prop guards and runtime region bounds remain. Every mapping edit
requires validation, rebuild and deployment. Each loader call fetches and adapts
the entry. Delivery relies on Contentful CDN caching; there is no process-local
content cache or stale fallback. Cached HTML follows the consumer MRT/CDN policy.

## Contentful API response contract

The [Content Delivery API](https://www.contentful.com/developers/docs/references/content-delivery-api/links/)
can return entries and their linked entries/assets in one request using `include`.
The default depth is one, the maximum is ten, and zero omits linked resources.
REST responses keep references in the entry and supply related resources in
`includes.Entry` and `includes.Asset`, unless an entry is already in `items`.
The same link-resolution functionality is available through the
[Content Preview API](https://www.contentful.com/developers/docs/concepts/links/).

The `include` parameter applies to the collection endpoint, not
[`/entries/{id}`](https://www.contentful.com/developers/docs/references/content-delivery-api/entries/get-an-entry/).
Our selected-entry loader requests `/entries?sys.id={id}&include={depth}&limit=1`,
where `depth` is the `contentfulReferenceDepth` site preference (default `3`).
Nested mapping resolves the resources returned in that response on MRT without extra
requests. Links beyond that depth, unpublished delivery content, and missing resources
may remain unresolved. Cross-space ResourceLinks are not resolved by this mapper.

Contentful's [JavaScript SDK](https://github.com/contentful/contentful.js) also offers
automatic inlining of resolvable links. This CAP uses raw REST responses and resolves
only the paths requested by the mapping.
