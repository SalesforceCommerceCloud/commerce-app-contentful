# Storefront installation and local tooling

Applies to `scripts/` and repository build/validation tooling.

`copy-to-storefront.cjs` implements `npm run install:storefront -- <root>` for an
existing Storefront Next repository. It merges the complete `package/storefront-next/`
overlay, overwriting matching files and retaining unrelated files. New overlay
files must copy automatically. Mapping JSON is overwritten too; document restoring
consumer mappings from version control before building. Removed source files are
not deleted from the destination.

Keep both portable skills and their sibling references together under
`.claude/skills/`. Their helpers use installed storefront dependencies, never this
checkout. Keep credentials, tests and build outputs outside the overlay.

The helper prints required setup but does not edit consumer configuration or
middleware. Preserve instructions for dependency installation, explicit CSP and
`contentfulMappings()` Vite registration, registry generation, private MRT secrets
and a consumer build. `target-config.json` intentionally registers no UI targets.
Consumer instructions live in `README.md` and `docs/commerce-app.md`.

Test copying into temporary destinations, including paths with spaces. Do not use
a real consumer checkout for a smoke test unless requested. Preserve useful
`contentful.install.*` diagnostics without secrets.

## Build and validation

`Taskfile.yml` owns orchestration; npm exposes common operations through thin
aliases. Use dependencies and existing CLIs rather than adding custom wrappers.
Keep mutating cleanup/type synchronization before concurrent compilation/copying,
and wait for assembly before artifact checks. Compiler and copy destinations must
remain disjoint. Read-only checks may run concurrently; fixes must not.

`src/package/cartridges/` compiles directly into `dist/package/cartridges/`.
Other CAP inputs live under `package/`; only assembled `dist/package/` is
installable. Tests/declarations stay outside the CAP output. Standalone validators
consume existing output and never rebuild. Consumers share `run: once` only in
one Task invocation. Forward arguments to the requested operation, clearing them
for prerequisites.

`tools/validation/` contains integration-specific guards supplementing the B2C
CLI, ISML linter and Klaus project validation. `tools/eslint/` owns ESLint configs
and rules. Preserve negative enforcement fixtures and both source/runtime module
resolution; declaration files cannot satisfy runtime imports. See
`docs/development.md` for commands and validation limits.

Remote watch/debug/log operations are explicit Task workflows, excluded from the
local build. Inspect CLI help without connecting to a sandbox unless authorized;
see `docs/sandbox-development.md` and `.ai/b2c-tooling.md`.

## Demonstration seed tooling

`seed-contentful-about-us.cjs`, `seed-contentful-home.cjs` and
`contentful-demo.cjs` own local blueprints and the shared provisioning workflow.
Their comments own plan/recovery contracts; consumer instructions belong in
`docs/contentful-demos.md`. Keep schemas and values aligned with mappings/views.
The homepage baseline is the fallback in `src/routes/_app._index.tsx`, not the
authored homepage library; About Us uses the empty-region fallback. Preserve these
baselines when updating source discovery.
Preserve interrupted-run recovery tests. Local plans remain network-free; remote
writes require an explicit target and management access. CMA credentials and
provisioning helpers never ship in the storefront overlay.
