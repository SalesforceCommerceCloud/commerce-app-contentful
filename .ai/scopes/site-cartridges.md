# Site services and connection health

Applies to `src/package/cartridges/site_cartridges/`. Paths below are relative to that directory unless noted.

Start in `int_contentful/cartridge/scripts`.

BM management passes an explicit selected site to `fetchContentTypes`.
`getConfig` and the health hook always use the configured Delivery host/token,
space and environment. There is no preview-mode preference, API-mode override or
credential fallback. Status uses `getPreviewConfig`/`fetchPreviewContentTypes` for
its explicit Preview row only when a Preview key is configured; missing keys never
fall back across APIs. These explicit functions do not change the Delivery defaults
used by the CAP health hook or pickers. Guided Setup retrieves the paired Delivery and Preview keys through its governed
Management service; connectivity checks use the saved site-specific credentials.

- `services/credentials.ts` accepts a trusted site and a typed `"preview" | "delivery"`
  API kind for credential lookup and ID construction; internal callers pass the kind
  directly without runtime revalidation.
- `services/cdaService.ts` reads current-site BM preferences and uses
  `LocalServiceRegistry` service `contentful.cda.api` for published-content calls.
  Guided Setup uses its separately governed `contentful.management.api` service.
  Preserve governed timeout/rate limits/circuit breaker from IMPEX.
- `searchContentEntries` uses explicit selected-site Delivery credentials. Exact IDs are resolved first; text queries
  use bounded pagination across all published entries. Empty queries return a
  bounded recent list whose overflow means "search for more", not a next page. Short nonempty token queries must not become unfiltered listings.
  Labels use each content type's Contentful `displayField`; non-string/missing
  values fall back to entry ID. Exact hydration never falls back to text search; API errors
  never become apparent no-match results. Never log queries or upstream bodies.
  The BM endpoint parses request values once; search services consume those trusted
  strings and numeric offsets without repeating request validation. IDs are opaque:
  preserve provider IDs and encode only when constructing requests, with no local
  character or length grammar. Every first-page query gets an exact-ID attempt.
- Content-type metadata supplies names and `displayField` labels through Delivery;
  schemas never reach browser payloads. The authenticated search endpoint can attach
  the safe name dictionary. Metadata failure must not invalidate entry search.
- Standalone image/video assets use a separate `assets` service/search path and Delivery
  credentials. No mappings or entry content-type
  filters apply. Trust the assets collection and `mimetype_group` response contract,
  skipping only absent file URLs. Preserve provider metadata, queries, fragments and
  schemes; browser resolution/CSP governs loading. Keep exact saved-ID hydration separate from search pagination.
  `searchContentAssets` preserves the image API; `searchContentVideoAssets` shares
  its bounded search implementation with `mimetype_group=video`. Keep summaries
  media-specific; do not invent image dimensions or duration for videos.
- The Content Picker BM page links to Contentful content models using the selected
  site's preferences. It makes no API call; keep content-type summaries out of the
  service. Picker entry labels still fetch bounded type metadata. ECOM has no mapping
  parser, preference or schema validator.
- `hooks/checkConnectionHealth.ts` exports `checkConnectionHealth`, returns
  `dw.system.Status`, and uses localized message/remediation resources. Check
  missing connection settings before calling `/content_types?limit=1`.
  An empty collection is healthy. HTTP 401/403 and 429 are degraded; missing settings,
  malformed responses and other failures are unhealthy.
- Keep hook name, CAP domain and cartridge package hook pointer aligned. This is an
  on-demand health hook, not a scheduled job, and does not validate the MRT registry
  or independently deployed MRT credentials.
- `experience/components` contains shipped Page Designer definitions. Keep the
  selected-component editor type and decorated React metadata in sync; regenerate
  consumer metadata when changing React definitions.
- Service communication logging is off by default. The bearer-token filter is not
  a general response-content sanitizer. Use safe `contentful.*` application events
  for normal diagnostics; do not turn on payload logging as a routine fix.

For governed service and metadata work, use the `b2c-webservices` and `b2c-metadata`
skill routes in `.ai/b2c-tooling.md`; use `b2c-logging` for diagnostics.
