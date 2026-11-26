# Storefront Next Adapter Decisions

Applies to `package/storefront-next/`. Consumer contracts live in
[overlay setup](../../docs/storefront-next.md) and [mappings](../../docs/model-mappings.md).

- Keep storefront routing/rendering out of shared BM/services. Use the generated
  registry, never a renderer allowlist. Mapped roots bypass Page Designer decoration;
  descendants use native Region and occurrence IDs tied to the authored owner.
  `EmbeddedSubtreeProvider` protects outer editing identity. Native Region consumes
  pre-collected data, so generated children cannot invoke independent component loaders.
- Keep source provenance beside mapped props, never encoded inside their values.
  Terminal JSON objects/arrays pass through; do not recursively inline Link objects
  or fetch each link separately. No process-local cache or stale content fallback.
- The parser is shared by the server wrapper, Vite plugin, and portable mapping
  skill. Parser acceptance does not establish props, loaders, or deployment. Keep
  both shipped skills/helpers aligned with installed consumer contracts; never save
  provisional renderer IDs before registration confirms them.
- `target-config.json` deliberately has empty UI targets: extension metadata discovery
  does not require public components/context providers. Do not expose connection config.
- Keep image/video loading published-only and independent of entry preview/mappings.
  Preserve returned media URLs without hostname allowlists; optional poster failure
  must not suppress a valid video.
- Demo routes preserve ordinary routes and Contact. Commerce work belongs in a
  route-scoped context, never mapped component loaders. Keep schemas/mappings/seed
  blueprints aligned, and keep Management tooling outside the overlay.

For SDK lifecycle and final-response framing pitfalls, read
[preview constraints](../contentful-live-preview.md). Repository compilation and
transpiled fixtures do not establish a consumer build or deployed SDK behavior.
