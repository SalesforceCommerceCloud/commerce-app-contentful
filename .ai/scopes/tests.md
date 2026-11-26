# Test Design and Verification Limits

Read before changing tests or fixtures. Commands live in
[development](../../docs/development.md); runners/configuration in `Taskfile.yml`
and `tools/typescript/`. Do not duplicate those inventories here.

## Required Test Design

- One behavior and condition per named test, normally one primary assertion.
  A coherent returned contract may use one structural comparison. Preserve meaningful
  cross-layer integration contracts; do not replace them with source-spelling checks.
- Parameter cases register independently with explicit names, inputs, and expected
  values. Each callback creates fresh mutable state. Do not loop independent scenarios
  inside callbacks or share one test's results with another.
- Assertions are unconditional. No `if`, `switch`, ternaries, or short-circuit guards
  to select scenarios, assertions, or expected results, including inside helpers.
  Do not hide these choices behind a `check` callback or scenario assertion helper.
- Stateful fakes may route dependency calls, construct fixtures, discover inputs,
  or safely clean up partial setup. That branching must not select the guarantee
  being asserted. Keep predicate assertions and real integration workflows readable.
- Capture observations, then assert after application callbacks complete: assertions
  inside application-invoked callbacks may be swallowed as ordinary application errors.
- Exercise public/native entry points; do not export private functions just for tests.
  Keep assertions visible to the owning test, not hidden in builders. Mock at module
  boundaries; unexpected imports fail. No live credentials/network/platform writes.
- Test behavior, not static copy, capitalization, styling, or fixed section placement.
  Retain dynamic visibility, accessibility, privacy, security, and destination wiring.
- For response-boundary rejection cases, invalidate only the targeted field while
  required siblings remain valid. Helper tests do not prove the loader accepts real data.
- Reuse faithful native fixtures. Do not invent impossible platform shapes to create
  defensive branches, bypass generated types, or use declarations as runtime modules.
- Independent review must inspect every changed callback and helper for these rules;
  compilation and coverage cannot perform that review.

## High-Value Fixture Boundaries

- Cartridge tests execute emitted JS in VM/JSDOM, not Rhino. Editor fixtures load
  shipped resources in order, including real bundled Lit, and await `updateComplete`.
- Preserve picker REST-initialization versus BM-session separation, absent parent
  access, token renewal, `about:srcdoc`, restricted headers, and pipeline completion.
  See [picker pitfalls](../page-designer-picker.md).
- Preserve browser lifecycle/endpoint/persistence guarantees even where execution
  overlaps. Do not duplicate service scenarios without an additional guard.
- Skill tests must verify copied-folder portability with storefront dependencies.
  Vite tests cover fresh startup/build and generated-registry ordering.
- Retain negative lint/compiler/XML/ISML enforcement fixtures and source/emitted
  module resolution. Type assertions cannot prove runtime responses are valid.

## Coverage and Claims

- Keep 100% per-file lines, branches, functions, and statements in both c8 and native
  V8 gates, including anonymous callbacks. Keep all-files/subprocess collection;
  only bundled third-party Lit is excluded, not first-party browser bundles.
- Do not use coverage-ignore annotations to hide reachable behavior; test it or
  remove redundancy. Keep coverage scopes aligned when adding executable modules.
- VM/schema/React checks do not prove native module/session/CSRF enforcement, Rhino
  execution, Contentful permissions, iframe messaging/focus/CSP, browser playback,
  consumer storefront builds, or live connectivity. Report these limits accurately.
