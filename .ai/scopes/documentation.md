# Documentation Conventions

Applies to root/packaged READMEs and `docs/`.

- Use the root README and `docs/commerce-app.md` as models: a short functional
  introduction, then focused installation/configuration/usage and example links.
- Write for developers adopting the app. Keep shared prerequisites/quick-start
  steps in the README; feature-specific contracts belong in their own guide.
- The four parts are Commerce App, Storefront Next overlay, demos, and mapping tools.
  Live Preview settings/setup stay in `docs/live-preview.md`; worked examples stay
  under `docs/examples/`. Link rather than repeat.
- Use “B2C Commerce” for the platform and “Business Manager service credentials”
  for its credential records; distinguish both from Managed Runtime.
- Use title case, Oxford commas, and “Storefront Next” in prose. Preserve actual
  identifiers, commands, paths, and URLs. The extracted CAP's `package/README.md`
  needs fully qualified public links; repository documents use relative links.
- Preserve copy-ready examples, permission/credential handoffs, observable failure
  and caching behavior, and operational limits consumers need. Repair anchors and
  executable-example references when moving content.
- Do not document helper inventories, compiler plumbing, or implementation narration.
  Agent notes retain only non-obvious decisions/pitfalls not readily recoverable from
  source or public references. Do not turn `.ai` into a second code/documentation copy.
- Describe the current app, not session history or obsolete adoption/migration paths.
