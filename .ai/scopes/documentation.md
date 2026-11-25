# Consumer documentation guidance

Applies to the root README, `package/README.md` and `docs/`.

- Write for developers installing, configuring and using the app. Describe
  functionality, prerequisites, configuration and usage with concise instructions.
- Keep the root README a quick start and guide index. The packaged README serves
  an extracted CAP; use fully qualified public documentation URLs there and
  repository-relative links between source documentation files.
- Keep setup canonical in `docs/configuration.md`, renderer authoring in
  `docs/model-mappings.md`, direct embedding in `docs/storefront-components.md`
  and preview setup in `docs/live-preview.md`. Link rather than repeat instructions.
  Guided Setup does not need a separate guide that narrates its controls.
- Preserve copy-ready examples, API/configuration contracts, permissions,
  credential handoffs, observable failure/caching behavior and operational limits
  developers need to act on. Keep commands aligned with `Taskfile.yml`.
- Omit source-discoverable implementation narration, helper inventories and
  compiler/test plumbing. Put narrow explanations in source comments and only
  non-obvious maintenance constraints in the related existing agent guide; remove
  duplicates already covered there.
- Document the current CAP. Omit historical upgrade instructions; Contentful's
  model-creation migration DSL is an authoring tool, not a CAP upgrade mechanism.
- Preserve executable examples and their tests, especially starter mapping JSON
  and complete direct-embedding routes. Repair file links and heading anchors
  when moving content. Local checks do not establish consumer builds or native
  sandbox/browser behavior.
