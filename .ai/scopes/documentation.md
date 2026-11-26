# Consumer documentation guidance

Applies to the root README, `package/README.md` and `docs/`.

- Write for developers installing, configuring, and using the app. Describe
  functionality, prerequisites, configuration, and usage with concise instructions.
- Match the root README and `docs/commerce-app.md`: short functional introduction,
  focused installation/configuration/usage sections and links to worked examples.
  Avoid exhaustive control narration, repeated verification lists and helper inventories.
- Use “Storefront Next” in prose and headings. Preserve technical identifiers,
  commands, paths, and URLs that use abbreviated names.
- Use the Oxford (serial) comma before the final conjunction in lists of three
  or more items, including headings, tables, and examples.
- Use title case for document titles and headings: capitalize major words, keep
  short articles/conjunctions/prepositions lowercase unless first or last, and
  preserve product names and technical identifiers.
- Keep shared requirements and quick-start installation instructions canonical in
  the root README. Link to them instead of repeating them; retain additional
  feature-specific prerequisites and extracted-package instructions where needed.
- Keep the root README a quick start and guide index. The packaged README serves
  an extracted CAP; use fully qualified public documentation URLs there and
  repository-relative links between source documentation files.
- Organize consumer setup around the README's four parts: `docs/commerce-app.md`
  (Commerce App), `docs/storefront-next.md` (overlay), `docs/contentful-demos.md`
  (demos), and `docs/model-mapping-tools.md` (tools/skills). Keep detailed mapping,
  loader, video and preview contracts in their focused reference guides. Put worked
  examples under `docs/examples/` and link to shared setup rather than repeating it.
- Keep Live Preview setup, BM preview settings and preview behavior canonical in
  `docs/live-preview.md`; other guides link there. Worked customization examples
  remain under `docs/examples/`.
- Preserve copy-ready examples, API/configuration contracts, permissions,
  credential handoffs, observable failure/caching behavior, and operational limits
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
