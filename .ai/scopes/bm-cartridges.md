# Business Manager Constraints

Applies to `src/package/cartridges/bm_cartridges/`.
Read [picker pitfalls](../page-designer-picker.md) for session/CSRF and native dialog work.

## Pipelets and Persistence

- Standalone `scripts/contentful/*.ts` adapters need global `execute(pdict)`, not
  CommonJS wrappers. Declare outputs in adapter JSDoc and pipeline XML: native
  pipelets reject undeclared dictionary writes even when VM tests accept them.
- Keep Script pipelets non-transactional. The preferences helper owns atomic writes
  and readback inside the transaction; mismatches must roll back. Null can mean a
  cleared string, while false/zero remain real values.

## ISML and Lit Pitfalls

- ISML includes share evaluation scope: do not redeclare initializer constants or
  supplied `URLUtils`. Build SVG fragment URLs within one expression.
- Native ISML treats non-null, non-Boolean conditions as true even for zero/empty
  strings. Use explicit Booleans. The repository's residual guard exists because
  the Node linter misses this distinction.
- Do not place literal `{0}` link placeholders in ISML expressions. Prepare localized
  fragments server-side, encode text, and let the template own the link markup.
- Keep reactive Lit fields `declare`d so emitted class fields do not shadow accessors.
  Preserve light DOM and native MenuFrame ownership; do not inject another SLDS shell.

## Secrets and Guided Setup

- PAT access is the user's real account access; only our governed operations are
  GET-only. Never infer that a PAT itself is read-only or revoke it on cancellation.
- Preserve synchronous secret/DOM clearing on pagehide/disconnect, late-work guards,
  and persisted-pageshow handling. Reconnection must not resurrect submitted secrets.
- Only explicit transient Guided Setup export may reveal newly discovered API keys.
  Never read back saved credential passwords or include a Management token in exports.
- A saved connection followed by refresh failure is still a completed save. Preserve
  the credential/MRT handoff and prevent stale manual submission without claiming
  persistence failed. Do not probe Delivery/Preview before keys are entered natively.
- Credential popup checks must observe document identity/readiness and closure,
  never native forms or passwords. Ignore about:blank/initial loads, tolerate
  temporary cross-origin access loss, coalesce checks, and clean up timers.

## Localization

- Use the shared `uiResources` adapter for app UI copy: native Resource lookups can
  follow BM data locale. Resolve request UI region, language, then explicit English;
  never mutate locale state or fall back through a data-localized base bundle.
  Keep `_en` anchors aligned with the English fallback bundles. Browser
  placeholders are literal numbered substitutions; Java MessageFormat has different
  apostrophe escaping. Keep complete media-specific messages and CLDR count fallback.
- Native enum tokens and literal custom-editor/CAP labels do not resolve cartridge
  resource keys. Resource bundle subdirectories must mirror metadata paths;
  BM XML/IMPEX labels use `xml:lang`, not cartridge bundle lookups.
- BM interface language and storefront content locale are independent. Setup task
  translation policy lives in [installation guidance](impex.md).

- Keep all shipped locale bundles aligned with the English key/placeholder contract.
  Add language-specific plural forms without changing saved identifiers. Review
  back-translations separately from structural checks; native label wording and RTL
  layout still need sandbox verification. See development's UI Localization section.
