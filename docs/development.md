# Development and validation

[Quick start](../README.md) · [Agent guidance](../AGENTS.md)

This repository contains a CAP and a source overlay for an existing SFNext
storefront. It is not a standalone storefront.

## Setup

Use Node.js **22.16+ on the 22.x release line, or 24+**:

```sh
npm ci
npm run build
```

No sandbox credentials are needed for local checks. The pinned Task dependency
installs a checksum-verified binary from its official GitHub release, so `npm ci`
needs access to GitHub releases as well as the npm registry. No global Task, Go,
Java, Docker or system XML validator is required.

Keep dependency downloads in `package-lock.json` on `https://registry.npmjs.org/`.
`npm test` rejects other download origins and local/Git resolutions, independently
of a contributor's npm registry settings. Funding and source-repository links in
dependency metadata are unaffected. When updating dependencies, explicitly select
the public registry with `npm install --registry=https://registry.npmjs.org/`.

The lockfile check uses only Node.js built-ins, so it can also run before installing
dependencies:

```sh
node --test tests/tooling/package-lock.test.cjs
```

## Repository and package layout

| Path                      | Purpose                                                                             |
| ------------------------- | ----------------------------------------------------------------------------------- |
| `src/package/cartridges/` | Server/editor TypeScript, other browser scripts, ISML and assets.                   |
| `package/`                | Remaining CAP inputs, including IMPEX, configuration and the SFNext source overlay. |
| `dist/package/`           | Complete installable CAP assembled by the build.                                    |
| `tools/`                  | Repository validation, ESLint rules and test compiler configuration.                |
| `tests/`                  | Runtime tests and validation fixtures.                                              |

Build before installing `dist/package/`, or use `npm run package` to build and
create the ZIP in `dist/`. Do not install the incomplete `package/` inputs or
archive the repository root. Development dependencies, test outputs and type
caches are excluded from the CAP; the portable skills under
`storefront-next/.claude/skills/` intentionally ship.

Server cartridge TypeScript permits optional chaining (`?.`) and nullish coalescing
(`??`); the ES5 compiler target lowers both without requiring new runtime APIs.
Source lint still checks Salesforce runtime compatibility, and artifact lint checks
that emitted server JavaScript parses as ES5. Compilation does not polyfill
unsupported built-in APIs.

## Common commands

Run these at the repository root:

| Command                                      | Purpose                                                     |
| -------------------------------------------- | ----------------------------------------------------------- |
| `npm run build`                              | Check, compile, assemble and validate the CAP.              |
| `npm run package`                            | Build and create the CAP ZIP.                               |
| `npm run install:storefront -- <directory>`  | Copy the complete overlay into an existing storefront.      |
| `npm run lint`                               | Check ESLint, formatting and ISML without changing source.  |
| `npm run lint:fix`                           | Apply ESLint fixes.                                         |
| `npm run format`                             | Apply Prettier and ISML formatting fixes.                   |
| `npm test`                                   | Build, compile typed tests and run the complete test suite. |
| `npm run test:coverage`                      | Build and enforce 100% coverage for non-storefront code.    |
| `npm run install:demo:about-us -- <options>` | Prepare or explicitly apply the About Us sample content.    |
| `npm run install:demo:home -- <options>`     | Prepare or explicitly apply the homepage sample content.    |

`Taskfile.yml` defines the operations. Discover specialized checks, template
formatting, type synchronization, focused coverage and sandbox workflows with
`npm exec -- task --list`. Standalone artifact checks such as
`npm exec -- task validate:xml` inspect existing `dist/package/` output; run the
build first when sources have changed.

Tests, coverage and packaging each require a clean build. To share one build
across these operations, use one Task invocation:

```sh
npm exec -- task test test:coverage:management package
```

Separate Task processes do not coordinate writes to the output directories.
Avoid running independent build or test commands against the same checkout
concurrently. Within a build, independent lint checks, compilation/asset copying,
and artifact validators already run in parallel.

## SFNext compatibility

The core integration requires **SFNext template 2026.7.0 or later** and
`@salesforce/storefront-next-runtime` **1.1.0 or later**, which provides
`EmbeddedSubtreeProvider`. The CAP manifest expresses its minimum in template
version units, rather than runtime package version units.

The complete overlay also includes demonstration views that import native
storefront components. Check their component contracts in the target storefront
and run its full build/typecheck after copying the overlay. The core integration's
minimum version alone does not establish compatibility for every demonstration
view or a customized storefront. See [demonstrations](contentful-demos.md).

## Validation boundaries

Cartridge TypeScript compiles to ES5/CommonJS using `tsconfig.json`, with public
Script API and metadata-derived declarations supplied by Commerce Klaus. Generated
`.b2c-script-types/` declarations are synchronized during the build and stay
ignored. Compilation checks source contracts and blocks emission on errors; it
does not polyfill APIs or execute code in Commerce.

Server linting targets ECOM compatibility mode **22.7 or later**. The CAP does not
set the instance's compatibility mode; configure the target code version in
Business Manager. Browser assets have separate lint rules. The Configuration page and entry/image/video editors use
TypeScript and LitElement with light DOM, with sources beside their CSS under the
BM cartridge’s `static/` directory. Configuration uses a native ISML shell and
JSON view/save responses; Lit owns its controls and state. Build runs strict `tsc --noEmit` using
`tools/typescript/tsconfig.browser.json`, independently of the server compiler. Vite
then transpiles and bundles their browser modules and a shared, pinned
Lit runtime locally; installation requires no CDN or browser module loader. Other
static resources are copied unchanged. SFNext code uses the
consumer storefront's build and runtime configuration, and this repository does
not perform a complete storefront typecheck.

ISML checks combine `isml-linter` with a supplemental guard for missing/empty
inputs and mixed-expression fragment URLs such as
`href="${base}/sprite.svg#${icon}"`. Build that URL inside one expression instead.
These checks enforce the repository's supported template patterns in addition to
the Node linter. Do not suppress validation failures; verify rendering in a sandbox.

XML validation checks well-formedness and supported public schemas, followed by
local reference checks. Pipeline XML has no bundled XSD, so the B2C CLI reports
those files as `SKIP` for schema validation; well-formedness and the repository's
pipeline reference checks still apply. Unknown XML document types fail until a
validation policy is provided. Neither these checks nor literal-module checks
establish full pipeline control flow or resolve the active instance cartridge path.

CAP setup tasks use localized names and descriptions from the Business Manager
locale files under `package/app-configuration/translations/`. Keep `en-US.json`
aligned with `tasksList.json`; update the other languages when the English source
changes. Preserve task keys and recognizable product/component names. Review each
translation with an English back-translation to check meaning, omissions and
terminology. Automated checks verify structure and packaging, not translation quality.

## Tests and coverage

Suites are grouped under `tests/storefront-next/`, `tests/cartridges/<cartridge>/`,
`tests/scripts/` and `tests/tooling/`. Shared utilities live in `tests/helpers/`,
with area-specific fixtures beside their suites in `helpers/` subdirectories.
The runners discover test files recursively; helpers and compile-only type
fixtures are excluded. Large suites are split by behavior, such as picker
server/browser/session behavior and storefront rendering contracts.

Cartridge tests are authored as `tests/**/*.test.cts`; storefront and general tooling
suites remain `tests/**/*.test.cjs`. Test operations build the CAP, emit cartridge API
declarations to `dist/types/`, compile typed tests to `dist/tests/`, then execute
both sets with Node's test runner. The derived configurations live under
`tools/typescript/`; the cartridge build configuration stays at the repository root.

Typed tests check API usage during compilation and execute the emitted cartridge
JavaScript using mocked B2C APIs. They do not execute Rhino. Runtime tests remain
necessary for error handling, rollback, dynamic inputs and mock boundaries that
typechecking cannot establish. Storefront fixtures use mocks, DOM simulation and
TypeScript transpilation; passing them does not certify a consumer storefront build.

`npm run test:coverage` uses c8/V8 to enforce **100% lines, branches, functions
and statements for every file** in `tools/coverage.config.json`. It includes
emitted cartridge JavaScript (server and BM browser assets), repository scripts,
custom tooling under `tools/`, including files never loaded by a test and CLI
subprocess execution. Storefront code, test fixtures, root tool configuration
and non-executable assets are outside this gate. The separately bundled third-party
Lit runtime is excluded from both coverage gates; first-party editor bundles are
fully covered using the real runtime in JSDOM. Cartridge TypeScript is measured
through its emitted JavaScript. The same test execution also enforces native V8
line, branch and function coverage, including anonymous callbacks omitted from
c8's Istanbul function metric. Both gates must pass.

Open `coverage/index.html` for the browsable report; JSON reports are also saved
under `coverage/`. Test and coverage output stays outside the CAP.
`npm exec -- task test:coverage:management` retains the focused management gate
using Node's native coverage for faster, narrower feedback.

## Editor and sandbox workflows

See [B2C developer workflow](b2c-development.md) for editor setup, cartridge
upload/watch, debugging and logs. Remote operations are explicit and are not
prerequisites of local checks.

Use a sandbox to verify CAP acceptance and connection health, cartridge paths,
picker permissions/selection/publishing, rendered templates and multi-site
isolation. Validate SSR/hydration, images/CSP and live preview in the installed
consumer storefront. Local tests do not establish deployed behavior or App
Registry eligibility.

## Maintain the portable Contentful skills

Keep both skill folders under `package/storefront-next/.claude/skills/` with the
overlay. When mapping contracts or model-authoring behavior changes, update the
corresponding skills, examples and consumer guides in the same change.

The mapping validator loads the installed storefront's canonical `mappings.ts`
using that storefront's TypeScript dependency. It needs no generated parser copy
or synchronization step. Run `npm test` after changing the parser or skills;
review the prose/examples too, since parser acceptance does not establish their
accuracy or a renderer's suitability.

The model-generation skill uses Contentful's migration DSL to create content
models. Local mocked DSL tests do not establish live Contentful Management API acceptance.
See [mapping authoring](ai-model-mappings.md) and [model authoring](ai-content-models.md).
