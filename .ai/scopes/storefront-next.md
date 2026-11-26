# Storefront Next overlay

Applies to `package/storefront-next/`; paths below are relative to that directory.
This is a source overlay, not a standalone application. Inspect the consumer SDK,
aliases and generated registry before changing integration contracts. Consumer
setup belongs in `docs/`; upstream tooling routes are in `.ai/b2c-tooling.md`.

## Server and mapping contracts

Start at `src/components/contentful-content/loaders.server.ts` or
`src/extensions/contentful/lib/load-entry.server.ts`. Keep credentials, requests and
metadata-to-props transformation server-only. Browser components receive JSON props
and registered renderer IDs.

- Import `config/model-mappings.json` exclusively through
  `lib/model-mappings.server.ts`; keep `mappings.ts` canonical. `{}` disables all
  models. No implicit fallback or aggregate model-count/serialized-size limits.
- `fields` maps React props to paths from `entry.fields`. Defaults survive missing
  values; explicit null overrides them. Resolve requested paths using own properties
  and returned includes, without recursive inlining or per-link requests. Preserve
  JSON/prototype/path/reserved-prop/event-handler guards.
- Use generated importer tables. Root decoration is intentionally suppressed;
  descendants use native Region. Reject absent, recursive or loader-bearing targets.
  Explicit regions expand within bounds; ordinary JSON props remain unchanged.
  Bind generated occurrence IDs to the authored owner, preserving SSR/hydration and
  `EmbeddedSubtreeProvider` editing boundaries.
- Shared APIs are `loadContentfulEntry`, `loadContentfulImage` and
  `loadContentfulVideo`. Routes pass string IDs, then component data and a unique
  `component.id`; JSX does not fetch. Page Designer adapters only unwrap selections.
- Fetch on every call; no process-local content cache or stale fallback. Shared
  request handling owns retries/timeouts and safe diagnostics. Validate external
  IDs before credential/preference reads using the shared `resource-id.ts` contract;
  do not add duplicate or differing ID policies.

Non-secret settings come from synchronized site preferences; only Delivery/Preview
tokens and the preview access secret use private MRT variables. Transport settings
are per-call. Resolve locale through `getContentfulLocale(context)`, including the
current site's `default` sentinel. No hardcoded language/env fallback. Preview
access authorization precedes preferences; authorized entry preview may override
locale with `cf_locale`. Do not publish connection configuration or credentials.

## Assets and consumer integration

Images/videos remain published-only, independent of mappings and entry preview.
Trust provider field types/endpoint identity while checking media kind and file
presence. Preserve original URLs, schemes and MIME metadata without hostname
allowlists; the browser and CSP govern loading. Images explicitly generate supported
responsive transformations, falling back to the original URL on parse failure.
Video originals have no transcoding/generated poster/caption relationship. Optional
poster failure must not suppress valid video. Preserve native controls, muted
autoplay, caption CORS and request-locale behavior.

Keep `target-config.json` with empty `components`/`contextProviders`: extension
metadata discovery does not require public UI targets. Keep all installable files
in the overlay. Copying overwrites custom mappings and does not edit consumer
configuration. Explicitly register `contentfulMappings()` in Vite and the image/
media CSP contributor in security middleware. The plugin checks structure and
registration on each fresh startup/build, with no live watcher; it cannot establish
renderer prop/loader/deployment compatibility.

Core embedded rendering requires the Storefront Next `EmbeddedSubtreeProvider` contract;
see `docs/development.md` for template/runtime requirements. The full overlay's
homepage also requires native Hero/HeroCarousel contracts described in
`docs/contentful-demos.md`. Verify actual APIs, not version labels alone.

Repository compilation covers cartridge sources, not the complete Storefront Next overlay.
A consumer build/typecheck and deployed browser checks remain necessary for
aliases, registry generation, security APIs, server/client separation and hydration.

## Portable skills

Changes to mapping, traversal, regions, renderer eligibility or SDK requirements
must update `generate-contentful-mappings` contracts, examples, workflow and
helpers together. Test copied-skill operation through `tests/scripts/mapping-skill.test.cjs`.
The skill executes the installed storefront parser using storefront TypeScript;
missing dependencies need actionable errors. Parser acceptance alone does not
verify props, loaders or deployment. Never save provisional renderer IDs before
registration confirms them. Discovery does not authorize component exposure changes.

The sibling `generate-contentful-models` reuses those contracts for component-driven
proposals and creation-only Contentful artifacts. Preserve design/remote-apply
boundaries and readback before verified mapping writes. Its model-creation DSL is
a developer artifact; no CMA credential or authoring dependency belongs in MRT.

## Preview and demonstrations

Read `.ai/contentful-live-preview.md` before changing the SDK/provider/CSP adapter.
Authorize every request server-side, protect preview HTML/data from caching and
preserve root framing middleware. The lazy native React provider owns inspector
hooks; save events trigger server revalidation. Never globally enable preview CSP.
Keep image/media and preview policies separate, preserving ordinary ancestors,
merchant sources and nonces.

The supplied extension route is discovered by flatRoutes; install its dependencies
even when preview is disabled. Preserve public component/route/API names and update
imports, examples, installer guidance and parser discovery together when moving
files. Consumer copy merges without deleting old files.

Demo setup belongs in `docs/contentful-demos.md`; route/helper comments own
orchestration. Keep schemas, mappings and seed blueprints aligned. Preserve
published-only/no-store/noindex routes, loader-free mapped renderers and unchanged
native routes/Contact. Commerce work uses route-scoped data context, never mapped
component loaders. Consumer builds/browser checks establish native and streaming
contracts beyond mocked tests.
