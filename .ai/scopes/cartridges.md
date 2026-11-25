# ECOM cartridge guidance

Applies to `src/package/cartridges/`. Paths below are relative to that directory unless noted.
Server scripts and Lit browser components are TypeScript. Other static browser assets remain
JavaScript. Editor sources live beside their CSS under the BM cartridge’s `static/`
directory. Their browser-only strict configuration is `tools/typescript/tsconfig.browser.json`,
and Vite bundles them into the matching BM static output. Server compilation excludes
`static/`, and asset copying excludes TypeScript so the parallel build outputs stay disjoint. ESLint rejects
server JavaScript sources outside `static/` so they cannot bypass compilation. Build output is
emitted directly into `dist/package/cartridges/`, mirroring the grouped source layout.

Server modules execute in Salesforce's Commerce Cloud Script API with ECOM code
compatibility mode **22.7 or later**, not Node.js or MRT. Use TypeScript `import X = require("dw/...")` and `export =` for CommonJS
helpers; standalone pipelet actions retain their global `execute` entry point.
Use only APIs supported by Rhino in mode 22.7 and syntax permitted by the scoped
ESLint preset. Server TypeScript may use optional chaining (`?.`) and nullish
coalescing (`??`), which compile to ES5 without runtime helpers. Emitted server
JavaScript must parse as ES5; source runtime/API restrictions remain enforced.
ES5 emission does not polyfill modern APIs. Do not introduce Node,
DOM, React, server-fetch or TypeScript runtime dependencies into server modules.

The static Page Designer picker runs in modern browsers and may use modern browser
JavaScript and DOM APIs. Its editor definition still runs server-side under Rhino.

- Site cartridge: `int_contentful`; services, health,
  Contentful type metadata and Page Designer component metadata.
- BM cartridge: `bm_contentful`; custom editor definition,
  ECOM initialization and sandbox JS/CSS resources.
- Keep cross-cartridge imports intentional. BM uses an explicit site-cartridge
  module identifier, including the health hook's service dependency. Generic internal
  module filenames must resolve within the app rather than another cartridge.
- Diagnostics use the site cartridge's `scripts/diagnostics.ts`, prefix
  and category `contentful`. Pass only selected identifiers/counters/statuses.
  Exception messages/stacks and service response bodies can expose secrets/content.
- Run `npm run lint` to enforce the ECOM 22.7 preset and modern browser rules.
  Preserve existing `let` declarations covered by ECOM compatibility checks,
  even when Node/browser lint would prefer `const`; do not apply those fixes across runtimes.
- Validate affected `experience` definitions with `b2c content validate`; execute
  root `npm test` for mocked runtime behavior. Real registration/path/session issues
  require an installed sandbox app.

## Local validation tools

Validate external inputs once at their receiving boundary and pass trusted values
to internal consumers. Explain non-obvious guards in source comments; do not impose identifier grammars
or arbitrary size/syntax limits. Use platform guarantees (native parameter objects, trimmed string values,
site and service-result types) rather than revalidating them. Keep request permissions,
CSRF, operational numeric bounds, verified writes and external response checks where
they establish an actual contract. Encoding URL components and serializing output
remain separate from input validation.

Normalize untrusted host values once at event intake, then keep typed internal
state rather than repeating `typeof`, shape or whitespace checks in getters,
rendering and validity calculations. Preserve meaningful distinctions such as a
malformed selection versus an explicitly cleared optional value. For app-owned
responses constructed under shared types, trust that contract instead of adding
partial runtime schema checks; retain transport handling, response discriminators
and operational invariants such as editable models requiring CSRF. Type assertions
alone do not validate external provider data. Judge checks by the data’s producer
and trust boundary, not merely by whether another check exists: app-owned typed
summaries do not need client-side schema validation even when it is their only
runtime shape check.

Run `npm exec -- task check:types` for server TypeScript and public Script API contracts, `npm exec -- task validate:isml` for templates, and `npm exec -- task validate:xml` for
official XSDs plus static cartridge references. See `docs/development.md` for setup.
Use `npm run format` for Prettier formatting of supported files; never force its
HTML/XML parser onto ISML. Use `npm exec -- task format:isml` for ISML-aware formatting, then validate.
Keep server and browser TypeScript in separate compiler and lint scopes. Use standard
`tsc` ES5/CommonJS emission and Commerce Klaus public declarations; do not add
custom ambient platform models or a custom compiler. `copyfiles` copies non-TS
assets because `tsc` does not copy arbitrary files. `npm run build`
checks, emits and assembles the CAP; tests execute emitted JavaScript. Type checks
and ES5 emission do not establish API availability or replace sandbox execution.

Use the official Salesforce B2C Commerce editor extension for ISML formatting and
Script API IntelliSense; see `docs/sandbox-development.md`. Selected platform skill
routes are in `.ai/b2c-tooling.md`. Remote watch/debug/log shortcuts are opt-in.

Internal JavaScript helpers use short names because their cartridge paths already
identify Contentful. Preserve the Contentful namespace on pipeline routes (shared
BM action names), the `contentfulHealth` resource bundle (cartridge-path lookup),
and `Content/contentfulContent.json` (the generated Page Designer component ID).
These names are functional identifiers, not redundant helper filenames.
