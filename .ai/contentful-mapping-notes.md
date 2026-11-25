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

Field traversal uses own properties only. Already-resolved objects also work.
Terminal objects and arrays pass through unchanged, including embedded Link objects.
Reject cyclic/non-JSON props; never fetch Contentful from the browser.

MRT reads mapping JSON from the source overlay and reference depth through
`getSitePreferencesLazy`. There is no mapping fallback; `{}` disables all models.
There are no aggregate model-count or serialized-size limits, while structural
path/default/prop guards and runtime region bounds remain. Every mapping edit
requires validation, rebuild and deployment. Each loader call fetches and adapts
the entry. Delivery relies on Contentful CDN caching; there is no process-local
content cache or stale fallback. Cached HTML follows the consumer MRT/CDN policy.

## Linked-resource requests

`load-entry.server.ts` must use `/entries?sys.id={id}&include={depth}&limit=1`:
Contentful's `include` parameter does not apply to `/entries/{id}`. The
`contentfulReferenceDepth` site preference defaults to `3`; zero omits includes.
Resolve only requested mapping paths from `items`, `includes.Entry` and
`includes.Asset`, with no per-link requests or recursive inlining. Missing,
unpublished, beyond-depth and cross-space resources may remain unresolved.

Reference: [Contentful link resolution](https://www.contentful.com/developers/docs/references/content-delivery-api/links/).
