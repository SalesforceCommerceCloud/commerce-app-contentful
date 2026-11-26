# Tests and verification limits

Applies to `tests/`, test fixtures and verification changes.

`npm test` depends on the validated build, generates cartridge declarations in
`dist/types/`, compiles cartridge-related `.test.cts` files into `dist/tests/`, then
runs those emitted tests alongside `tests/**/*.test.cjs`. Configuration lives under
`tools/typescript/`; neither declarations nor tests belong in `dist/package/`.
Use `npm exec -- task test test:coverage:management package` to share build and
test preparation within one Task invocation.

Cartridge fixtures execute emitted `dist/package/cartridges/` JavaScript in Node
VM/JSDOM with explicit B2C mocks, not Rhino. Configuration and editor fixtures execute the shipped
resource order, including the real bundled Lit runtime, and await `updateComplete`
after UI/host changes before reading rendered state. `tests/types/editor-contracts.ts`
is checked with the strict browser configuration during the editor build; it is
never bundled or executed. Storefront Next fixtures use source from
`package/storefront-next/`; transpilation is not a consumer storefront typecheck.
Unexpected imports must fail. Keep network calls, real credentials and platform
writes out of unit tests.

## Organization

Group suites by ownership: `storefront-next/`, `cartridges/bm_contentful/`,
`cartridges/int_contentful/`, `scripts/`
and `tooling/`. Keep shared cross-suite helpers in `helpers/`; area-specific
fixtures live in that area's `helpers/` directory. Split large suites by behavior,
keeping fixtures free of test registration. The runners discover `*.test.cjs`
recursively in the source and emitted trees; compile-only `types/` fixtures and
helper modules are not test entry points. Management coverage selects the BM
`bm-*.test.cts` suites explicitly.

## Focused tests

Unit suites own one production module or native entry point. Name each test for
one behavior and condition, with normally one primary behavioral assertion. A
small coherent returned contract may use one structural comparison; do not pack
unrelated guarantees into snapshots or hide assertions in scenario helpers.
Register parameter rows as individually named tests, each with fresh fixture state.
Share builders and setup, never another test's results or mutable outcome.

Test exported functions, native execute/init entry points and browser event/state
boundaries. Mock collaborators at the unit boundary; do not export private source
functions solely for tests. Keep typed emitted-JS loaders and strict infrastructure
guards. Expose mock calls/results for the owning test to assert rather than hiding
product guarantees in fixtures. Use controlled timers/completion for asynchronous
units. Keep explicitly identified integration/contract suites for cross-layer
wiring, native session transport, persistence/readback and template/package policy.
Preserve their meaningful guarantees when redistributing assertions into units.

## Unconditional assertions and parameterization

Executed test cases must not use `if`, `switch`, ternaries or short-circuit guards
to choose a scenario, skip an assertion, select which assertion runs, or derive a
scenario-dependent expected result. Put explicit inputs, expected values and
case names in registration-time parameter tables, or use separate tests when the
behaviors/assertion shapes differ. Do not move the same branching into a `check`
callback or assertion helper. Each registered case must have a meaningful name and
fresh mutable fixtures; a failure in one row must not prevent reporting other rows.
Do not loop through independent scenarios inside a test callback.

Register explicit named cases outside callbacks; create mutable inputs and fixtures
inside each callback. For example:

```ts
for (const { name, input, expected } of [
  { name: "checked", input: "true", expected: true },
  { name: "unchecked", input: "", expected: false },
]) {
  test(`parses inspector ${name}`, () => {
    const api = configuration();
    const submitted = parameters({ contentfulPreviewInspector: input });
    assert.equal(api.parseSubmission(submitted).contentfulPreviewInspector, expected);
  });
}
```

When sharing case tables across runtimes, include a stable name and explicit inputs
and expectations in each row. Clone mutable row inputs inside each test or supply
a fixture factory; never share mutable module or fixture state between cases.

Branching that faithfully implements a fake dependency, discovers fixture inputs,
constructs one fixture, or safely tears down a partially initialized fixture can
remain. It must not decide which product guarantee
is checked. Record provider/request observations and assert after invocation or
completion; assertions inside application-invoked callbacks can be caught and
misreported as ordinary application errors. Keep actual predicate assertions
(e.g. membership checks) and genuine integration workflows readable rather than
replacing them with opaque snapshots. Reviewers must audit helpers as well as test
bodies and explicitly distinguish necessary fixture control flow from test logic.

Before handing off any feature or test change, review all added/changed test callbacks
and their helpers, including shared contract cases. Confirm each scenario registers
independently with a descriptive name, each assertion always runs, and expected values
are explicit rather than computed by scenario branches. Split unrelated assertions.
Stateful fakes may route calls conditionally, but must not choose the scenario or the
guarantee asserted. Coverage and compilation gates do not perform this review.

## Test contracts

- Do not add tests solely for static labels, capitalization, styling, section order,
  or placement of fixed content. Review those once. Retain tests for dynamic visibility,
  state changes, accessibility, security boundaries and destination/data wiring.
- Test observable behavior and enforcement failures, not source spelling or checks
  already guaranteed by compilation/schema validation. Keep integration-specific
  identities, contract coherence and negative validator fixtures.
- Typed helpers derive production APIs from generated declarations. Keep strict
  checking; narrow platform mocks and `unknown` external data preserve real
  validation boundaries. Compile-only negative fixtures must not run as tests.
  Type assertions in VM loaders do not prove runtime conformance.
- Model native APIs faithfully. Reuse HTTP-parameter/localization fixtures; do not
  invent impossible platform shapes to create defensive branches. Test untrusted
  provider data at intake and trusted downstream behavior separately.
- For response-boundary checks, register explicit accepted and rejected cases at
  the owning loader. Make only the targeted field invalid while keeping required
  sibling fields valid, so another rejection cannot hide a broken check. Helper
  tests alone do not establish that the loader accepts supported response formats.
- Preserve privacy assertions for diagnostics, persistence and exports. Check safe
  metadata and severity without logging credentials, content or raw exceptions.
- Picker integration fixtures must distinguish REST initialization from browser BM
  sessions, remove parent-window access, exercise Session bootstrap/token renewal
  and model restricted response headers plus pipeline completion. See
  [picker access contracts](../page-designer-picker.md). Model `about:srcdoc`
  with inherited origin for asset URLs; ordinary HTTPS fixtures can hide failures.
- Keep browser lifecycle, endpoint wiring and persistence assertions when they
  exercise distinct behavior, even if their execution overlaps. Do not duplicate
  picker service scenarios in isolated service suites without an additional guard.
- Mapping skills execute the installed storefront parser using storefront
  dependencies. Test copied-skill portability. Vite fixtures exercise fresh
  startup/build and generated-registry ordering; parser acceptance alone cannot
  establish renderer prop/loader/deployment compatibility.
- Lint tests must cover cartridge server/browser, Node and Storefront Next scopes using
  actual source paths. Preserve source and emitted-module resolution checks.
  Compiler fixtures cover rejected API/global/import contracts and `noEmitOnError`.
  XML/ISML fixtures retain integration-specific checks beyond upstream validators.

## Coverage and scope

`npm run test:coverage` uses c8/V8 with `tools/coverage.config.json` to enforce
100% lines, branches, functions and statements per file. Include every emitted
cartridge script/browser asset, repository script, custom tool under `tools/`.
Only the separately bundled third-party Lit runtime under the editor `vendor/`
directory is excluded in both gates; first-party editor bundles stay included.
Keep `all` enabled so unloaded files fail the gate, and preserve coverage collection
from CLI subprocesses. The same Node invocation enforces native V8 thresholds too,
including anonymous callbacks that c8's Istanbul function metric omits. Keep both
coverage scopes aligned when adding executable source directories. Storefront code, test fixtures, root tool configuration and
non-executable assets are outside this scope. Do not suppress uncovered behavior
with coverage-ignore annotations; test reachable paths or remove redundant code.

The preload helper attributes VM/JSDOM execution to deployed paths without editing
files on disk. HTML and JSON reports go under ignored `coverage/`.
`npm exec -- task test:coverage:management` retains the focused native V8 gate
for selected management helpers/actions; its include list belongs in `Taskfile.yml`.

Mocks and schema validation cannot establish native authentication/module grants,
CSRF enforcement, pipeline servlet behavior, Contentful permissions, deployment
or live connectivity. Real React/JSDOM tests improve lifecycle assertions but do
not establish iframe messaging, native modal focus, CSS, CSP or browser playback.
Consumer Storefront Next builds and focused sandbox/browser checks remain necessary for
those contracts. Report those boundaries accurately; do not claim Rhino execution
or full storefront compatibility from local tests.
