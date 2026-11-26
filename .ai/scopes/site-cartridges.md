# Governed Service Boundaries

Applies to `src/package/cartridges/site_cartridges/`.

- Delivery is authoritative for pickers and the CAP health hook; Preview is an
  explicit additional Status probe. Do not introduce cross-API credential fallback
  or infer MRT connectivity from a healthy B2C Commerce probe.
- Exact saved-ID hydration must never degrade into text search. Short nonempty
  queries must not become unfiltered listings; errors must not look like no matches.
  Metadata-name failures may fall back to IDs without failing an otherwise valid lookup.
- Keep request parsing at the BM endpoint, not duplicated in service helpers.
  Preserve provider IDs as opaque values and encode them only at URL construction.
- Trust the Delivery collection/MIME query contract for asset summaries. Preserve
  returned URLs, schemes, queries, and fragments; no hostname allowlist or invented
  video metadata. Browser resolution/CSP governs returned media.
- Communication-log token filtering is not a general response-content sanitizer.
  Use safe application events rather than enabling payload logging to investigate failures.
