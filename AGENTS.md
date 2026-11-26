# Contentful Commerce App: agent entry point

This repository packages a Salesforce B2C Commerce App (CAP), plus Storefront Next source
files for Contentful rendering. Read this file first; then read only the scoped
guidance and source files relevant to the task. Package-scope guidance lives under
`.ai/scopes/` so repository-only guidance is not included in the installed CAP. The portable Contentful
skills are deliberately shipped in the storefront overlay. Read the
appropriate entries below before editing their corresponding `src/` or `package/` sources.

## Navigation

| Work                                                    | Read next                                                                                                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Architecture, configuration boundaries, missing content | [Important contracts](#important-contracts)                                                                                                |
| B2C Commerce services and connection health             | [.ai/scopes/cartridges.md](.ai/scopes/cartridges.md), [site cartridge guidance](.ai/scopes/site-cartridges.md)                             |
| Page Designer picker and CSS                            | [.ai/scopes/cartridges.md](.ai/scopes/cartridges.md), [BM cartridge guidance](.ai/scopes/bm-cartridges.md)                                 |
| Picker authentication, authorization and CSRF           | [Picker access contracts](.ai/page-designer-picker.md)                                                                                     |
| React components, server fetching, mappings and CSP     | [.ai/scopes/storefront-next.md](.ai/scopes/storefront-next.md)                                                                             |
| Preview SDK lifecycle, rendering and security decisions | [.ai/contentful-live-preview.md](.ai/contentful-live-preview.md)                                                                           |
| CAP installation data, service definitions, preferences | [.ai/scopes/impex.md](.ai/scopes/impex.md)                                                                                                 |
| Copying files into a storefront                         | [Script and tooling guidance](.ai/scopes/scripts.md)                                                                                       |
| Tests and validation limits                             | [test guidance](.ai/scopes/tests.md)                                                                                                       |
| AI-assisted mapping generation                          | [Mapping skill](package/storefront-next/.claude/skills/generate-contentful-mappings/SKILL.md), [consumer usage](docs/ai-model-mappings.md) |
| Consumer documentation organization                     | [Documentation guidance](.ai/scopes/documentation.md)                                                                                      |
| Merchant setup and troubleshooting                      | [Quick start](README.md), [Debugging](docs/debugging.md), [Mappings](docs/model-mappings.md)                                               |

For component-driven model authoring, read the companion
[model-generation skill](package/storefront-next/.claude/skills/generate-contentful-models/SKILL.md)
and [consumer guide](docs/ai-content-models.md). Both skills ship in the storefront overlay.

The root `README.md` is the consumer quick start. The four part guides are
`docs/commerce-app.md` (Commerce App), `docs/storefront-next.md` (overlay),
`docs/contentful-demos.md` (demos), and `docs/model-mapping-tools.md` (tools/skills).
Worked examples live under `docs/examples/`; focused references remain in `docs/`.
For platform-specific work, read [.ai/b2c-tooling.md](.ai/b2c-tooling.md) for
selected upstream skills, documentation lookup and editor/sandbox tool boundaries.

This is the repository's only AGENTS.md entry point. Read the relevant `.ai/`
guides from the table before editing that area; they are not separate scope
overrides. Portable `SKILL.md` files remain with the storefront overlay so they
work in consumer repositories independently of this checkout.
Keep these documents concise and update the affected guidance when a contract changes.
Use source paths and documentation section names for rediscovery, not session history or
machine-specific workspace paths.

## Important contracts

- This integration renders selected entries inside Page Designer regions or from
  consumer route loaders via `loadContentfulEntry({ entryId, context })`. It ships
  one isolated authorized preview extension route and the separate, uncached
  `/contentful-about-us` and `/contentful-home` demonstrations. Both use namespaced
  models/sample setup tooling and preserve ordinary routes. About Us keeps Contact
  unchanged; the homepage composes editorial and deferred Commerce sections through
  a route-scoped data context, never mapped component loaders.
  Consumers own their other routing and failure policies.
- `contentfulEntry` is a plain `{ entryId: string }` custom-attribute object, or
  `null` when cleared. Only the server component loader unwraps it. A raw string
  does not satisfy the Page Designer custom-editor contract.
- B2C Commerce and MRT read non-secret BM site preferences. MRT reads only three secrets
  from environment variables: `CONTENTFUL_CDA_TOKEN`, `CONTENTFUL_PREVIEW_TOKEN`,
  `CONTENTFUL_PREVIEW_SECRET`. CAP health checks use only the configured Delivery API. BM Status also probes Preview when a key is configured. Content locale comes from the
  Storefront Next request site context; resolve its `default` sentinel through the current
  site's configured default locale. Authorized live preview may override it with `cf_locale`.
  Do not add public extension config or a browser connection-settings provider.
  Tokens are never synchronized by this app and must never be public config,
  editor data, saved component attributes, browser bundles, or diagnostic payloads.
- Storefront Next storefront mappings live in `src/extensions/contentful/config/model-mappings.json`,
  imported exclusively by `lib/model-mappings.server.ts`. There is no fallback;
  `{}` disables all models. The shared B2C Commerce integration owns no mapping parser or preference. Keep
  `mappings.ts` canonical. The supplied `vite-plugins/contentful-mappings.ts` must
  be explicitly registered as `contentfulMappings()` in the consumer Vite plugins;
  it validates structure and generated renderer registration on each fresh
  development startup/build, without a live watcher.
  The mapping skill executes that installed storefront parser using its TypeScript dependency.
  Structural guards and runtime region bounds remain;
  there are no aggregate model-count or serialized mapping-size limits.
- Keep BM configuration, pickers, governed services and diagnostics independent of
  storefront rendering. Storefront adapters own mappings, routing, presentation
  and caching; consume shared modules through explicit contracts.
- Keep configured Contentful API hosts unrestricted by domain; do not add hardcoded
  hostname allowlists to BM forms, B2C Commerce services, MRT configuration, preview
  provider props or discovery tooling. Default
  hostnames and CSP origins serve different purposes from configuration validation.
- Use Storefront Next's generated component registry, not a hardcoded renderer allowlist.
- Preserve `contentful.*` diagnostic event names and safe metadata conventions.
  Do not log content values, headers, tokens, or raw upstream exceptions.

## Working and checking

Inspect `git status` before edits and preserve unrelated work. This is a CAP source
repository, not a runnable Storefront Next storefront. Cartridge sources live in
`src/package/cartridges/`, including Lit editor TypeScript under the BM cartridge’s
`static/` directory; other CAP inputs live in `package/`. Build assembles the
complete `dist/package/`; never install/package the root or incomplete input tree.
Keep dependencies, credentials, tests, type caches and repository guidance outside
CAP inputs. Portable Contentful skills/helpers are the intentional exception.

Dependency updates must keep package-lock.json downloads on registry.npmjs.org;
`tests/tooling/package-lock.test.cjs` checks this without installed dependencies.
The pinned Task binary also requires GitHub release access during npm installation.

Before adding or changing any tests, read [test guidance](.ai/scopes/tests.md). This
applies to feature work as well as test refactors. Review every new test and helper
for focused assertions and independently named scenarios; passing coverage does not
verify these requirements.
When delegating implementation or review, include this test scope explicitly:
one behavior per test, unconditional assertions and named independent cases.
Independent review must check every new or modified test callback and helper before
completion, alongside production behavior and coverage.

Keep both shipped skills aligned with mapping/parser/renderer contracts, updating
references, examples and helpers together. Installed storefront contracts and
dependencies are authoritative; skills must not depend on this checkout. Parser
acceptance alone cannot verify props, loaders or deployment. Model creation requires
an explicitly requested remote target and management access.

```sh
npm ci
npm exec -- task test test:coverage:management package
```

`Taskfile.yml` owns commands/dependencies; npm scripts expose common operations.
`npm run build` checks formatting/lint/ISML, compiles cartridge TypeScript, assembles
assets and validates XML/references, CAP structure and Page Designer schemas.
Tests/coverage/package depend on build; combine them in one Task invocation to
share preparation. Standalone artifact validators consume existing output.
`npm run package` creates ZIPs in `dist/`; `npm run install:storefront -- <root>`
copies the storefront overlay. See [development setup](docs/development.md).

`npm run lint` checks ESLint, Prettier and ISML. `npm run lint:fix` fixes ESLint;
`npm run format` fixes Prettier/ISML formatting. ESLint lives in `tools/eslint/`,
with separate B2C Commerce 22.7, browser, Node and Storefront Next scopes; preserve scoped fixtures
in `tests/tooling/lint-config.test.cts`. Cartridge tests compile using configurations under
`tools/typescript/` and execute emitted JS with mocks; see `.ai/scopes/tests.md`.

Run `npm run test:coverage` when changing non-storefront executable code; it enforces
100% per-file coverage for cartridges, scripts and custom validation tooling.
Run relevant checks and report their scope accurately. Local tests/schema validation
do not establish Rhino execution, native BM enforcement, consumer Storefront Next builds,
browser behavior or live Contentful correctness. Do not deploy, push or change
external configuration unless authorized.
