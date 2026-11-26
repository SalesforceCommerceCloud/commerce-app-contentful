# B2C Commerce Maintenance Constraints

Applies to `src/package/cartridges/`. Runtime/API requirements and commands are in
[development](../../docs/development.md); platform references in [tooling](../b2c-tooling.md).

- Keep BM-to-site cartridge imports explicit. Do not add the site cartridge to the
  BM path merely to make a relative import resolve.
- Preserve separate browser/server compiler and lint scopes. ES5 emission does not
  prove Rhino API availability. Keep the standard compiler/public Script API types;
  do not add ambient shims to make unsupported runtime imports typecheck.
- Preserve existing B2C Commerce `let` declarations covered by compatibility fixtures;
  browser/Node prefer-const cleanup must not cross runtime boundaries blindly.
- Validate external data once at intake. Trust typed app-owned summaries and native
  parameter guarantees downstream; do not add redundant shape checks, ID grammars,
  or aggregate limits for hypothetical cases. Keep checks that guard actual trust
  boundaries and distinguish malformed data from explicitly cleared optional values.
- Retain Contentful namespaces where they are functional identities: pipeline routes,
  `contentfulHealth` resources, and generated component IDs. Their apparent repetition
  is not a reason to rename them.
