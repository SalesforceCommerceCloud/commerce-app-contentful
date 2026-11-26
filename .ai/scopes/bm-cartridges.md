# Business Manager and custom editors

Applies to `src/package/cartridges/bm_cartridges/`. Editor definitions live under
`bm_contentful/cartridge/experience/editors/contentful/`; browser assets are under
`cartridge/static/default/`. Read [picker access contracts](../page-designer-picker.md)
for authentication/module/CSRF and sandbox transport changes.

## Server and persistence boundaries

- Resolve the selected merchant through the public `Site.getCurrent()` API, never
  browser-supplied site IDs. Require full site-specific module access;
  saves require POST/CSRF. Do not use `readonlyEnabled` for these actions.
- `scripts/contentful/*.ts` are standalone global `execute(pdict)` adapters without
  CommonJS globals. Required helpers use CommonJS. Declare PipelineDictionary
  outputs in adapter JSDoc and matching XML bindings; native pipelets reject
  undeclared writes. Direct JSON public views finish with `stop-node`.
- Keep Script pipelets non-transactional; shared preferences helpers own atomic
  verified writes. Use the public preference setter and verify each value by
  readback within the transaction; a mismatch must roll back all writes. Null can mean a cleared string;
  false/zero do not mean missing.
- Never expose saved service credential passwords in form fields/errors/logs.
  Keep non-secret field descriptors, IMPEX metadata and consumer configuration
  instructions aligned.
- Validate external inputs once at intake; trust native parameter guarantees and
  downstream options. IDs are opaque; encoding belongs at URL construction.
  Keep operational bounds/header safety without invented ID/credential grammars.
- Pass explicitly selected sites into governed services. Do not invent installation
  state APIs or borrow native BM credentials. Connectivity status never establishes
  mapping/rendering compatibility; ECOM has no mapping settings or parser.

ConfigurationSave handles non-secret preferences only. Preview access is configured
directly through `CONTENTFUL_PREVIEW_SECRET` in MRT; do not add a BM preference,
input or export for it. The only CAP-owned password input is the temporary PAT.
Keep PAT input cleanup and transient Guided Setup key exports separate from the
non-secret preference form; preserve pagehide/disconnect and clipboard handling.

## Templates and UI

Use native BM navigation and supplied SLDS shell assets. Keep custom styles
namespaced, preserve licensed picker CSS notices, and do not inject a second full
SLDS stylesheet. State needs visible text as well as decorative icons/color.
Preserve accessible labels and safe text/encoded output for dynamic values.

ISML includes share evaluation scope: do not redeclare shared constants or
initializer-supplied `URLUtils`. Build complete SVG fragment URLs inside one
`${...}` expression rather than mixing expressions around a literal `#`.
Keep literal localization placeholders out of ISML expressions: prepare localized
`{0}` link fragments in server code and render each fragment with
HTML encoding around template-owned link markup. ISML non-null non-Boolean
conditions are true even for zero/empty strings;
use explicit Boolean conditions. The residual ISML guard covers syntax the Node
linter does not detect. Keep ISML-aware formatting, not Prettier's HTML parser.

## Configuration page

The native MenuFrame owns navigation/assets. One light-DOM Lit root owns all
Configuration controls, Guided Setup, drafts, and transient exports. The ISML shell
uses htmldoublequote encoding for JSON in the element’s data-initial-model attribute.
The component consumes/removes it once on connection; reconnection preserves state.
Never inject HTML or return full-page markup to a background request.

Data is an authenticated GET/XHR JSON model; Save retains server POST/CSRF validation
and verified writes. Both JSON branches stop after responding, without interaction
nodes. Normal models contain only non-secret values/key-set flags. Guided saves
refresh that model while preserving Rendering drafts and stable disclosure/control
nodes. Failed refresh keeps the explicit export and blocks stale manual submission.
Clear secret state/DOM synchronously on pagehide/disconnect and guard late work;
persisted pageshow resumes without retaining submitted passwords or PATs.
Use the shared native-popover pattern for copy notifications, with CSS anchoring
to the triggering button and timed state cleanup. Do not add manual coordinate
calculations or scroll/resize dismissal handlers.

## Picker behavior

Keep the stable `contentful-picker` module grant independent of Configuration/
Status access. Picker Start links to configured Contentful content models without
an API request. Search covers published content independently of storefront mappings.
Browser responses contain safe summaries, never credentials/full provider responses.

Entry selections save `{ entryId }` or null. Native asset/video breakout dialogs
stage `{ assetId }` until Apply; Cancel preserves prior selection. Page Designer
owns shell/focus management. Editor resources load localization, transport, the locally bundled Lit runtime, then
editor code. The entry and shared image/video roots use TypeScript and LitElement
with light DOM. Browser contracts and host globals live in the editor static
source directory’s `contracts.ts`;
keep inbound selection fields untrusted and outbound saved IDs typed as strings.
Use `declare` for reactive fields so emitted class fields cannot shadow Lit accessors;
keep SLDS/document selectors and native host messaging intact. Use ordinary Lit
text/attribute bindings, never `unsafeHTML` or dynamic template source. Keep list
keys stable and cancel pending work on pagehide/disconnect. Shared transport owns Session bootstrap/POST CSRF and cancellation;
resource-specific selection/item checks stay with editors.

Saved-ID hydration remains distinct from text search. Missing saved items are
invalid; transient errors preserve value/validity and allow retry. Query changes,
cancelled requests and late results never overwrite selection. Retain bounded
recent-entry behavior, independent search pagination and editor-instance caching;
source comments own detailed interaction/keyboard sequencing.

Media cards trust endpoint summaries. Preserve provider URLs with browser/CSP
resolution; `about:srcdoc` requires inherited `window.origin` for URL parsing.
Video cards are metadata-only; retain one selected preview node across redraws.
Keep dynamic labels/IDs text-only and names separate from grouping identity.

Pickers show localized errors without emitting browser console diagnostics.
Use Network and server-side diagnostics to investigate failures. A generic 403 cannot
identify native permission versus CSRF rejection. Local fixtures do not establish
native iframe layout/focus/CSP, module/session enforcement or browser playback.

## Localization

Use per-request Resource lookups: `contentfulManagement.properties` for management,
`contentfulPicker.properties` for editors/endpoints. No module-level translated
caches or translated technical IDs. Keep full media-specific messages, CLDR count
fallback and literal numbered browser substitution separate from Java MessageFormat.
English supplies `one`/`other`; missing extra CLDR categories use translated
`other`, while missing `one`/`other` use platform bundle fallback. Preserve
media-specific complete messages and numbered placeholders; double literal
apostrophes only in Java MessageFormat messages. Native enum tokens and literal
custom-editor/CAP JSON labels do not resolve cartridge resource keys.
Use textContent/attributes or encoded ISML, never dynamic HTML. Metadata bundles
mirror component paths under `templates/resources/experience/`; BM XML/IMPEX
labels use `xml:lang`. Keep fallback bundles aligned with metadata.

### Translation Resources

The CAP ships English fallback bundles. Add UTF-8 locale-suffixed siblings (for
example, `contentfulManagement_de.properties`) under
`src/package/cartridges/bm_cartridges/bm_contentful/cartridge/templates/resources/`.
Management strings use `contentfulManagement.properties`; picker strings use
`contentfulPicker.properties`. Native component/attribute labels use
`experience/components/Content/*.properties`, and group labels use
`experience/componentgroups/*.properties`. Preserve those subdirectories.

Navigation labels live in `bm_contentful/cartridge/bm_extensions.xml`; preference
labels live in `package/impex/install/meta/system-objecttype-extensions.xml`.
Preserve their `x-default` fallbacks. Health-hook translations use locale-suffixed
`contentfulHealth.properties` in the site cartridge's `templates/resources/`.
Installed setup-checklist translations are separate JSON files under
`package/app-configuration/translations/`.

After deploying localization changes, reload BM and reopen Page Designer. BM
interface language is independent of storefront content locale; these resources
do not translate Contentful-authored content.

## Guided Setup

Configuration's module grant, selected-site login and POST/CSRF rules also protect
Guided Setup. Consumer steps live in `docs/commerce-app.md#guided-setup`; server/browser
comments own temporary-session and refresh internals.

The PAT has the user's account access; only the app's governed requests are GET-only.
The app never generates/revokes PATs. Preserve password-only input and prompt
clearing, selected-site private session expiry and disposal after save/cancel/
authorization failure. PATs never reach preferences, browser storage, views, logs,
URLs or MRT exports.

Keep exact grant filtering, server-side key re-reads and post-entry credential checks and shared atomic writes.
Guided saves write only non-secret connection preferences. Only explicit
administrator Delivery/Preview export may reveal newly discovered keys;
never export a Management token. Regional defaults do not restrict manual hosts.
Use fixed localized failure codes, not raw provider errors. Invalid or rejected PATs
return to the PAT control with field-level, accessible error feedback; editing or
clearing the PAT removes that feedback. The PAT input uses native required/nonblank
validation; empty or whitespace-only values never start connection requests. Other
setup errors use the section status. A failed model refresh
must not misreport a completed save. Sandbox checks remain necessary for native
permissions, US/EU connectivity, styling and clipboard behavior.

`npm run build` runs source, template and artifact validation. See
`docs/development.md` for targeted Task commands and `.ai/scopes/tests.md` for mock
boundaries. Read upstream BM/ISML guidance through `.ai/b2c-tooling.md` when needed.

Service credential links use native `ServiceCredential-DisplayDetails` with the
credential UUID, resolved server-side. Normal configuration models contain only
IDs, edit URLs and password-presence flags. Temporary Guided Setup exports include
discovered tokens, never saved passwords. Link clicks copy tokens and open a native
editor popup synchronously. Subsequent completed document loads and closure
trigger the same Status probe through a Configuration-authorized POST/CSRF action
without requiring a PAT session. Observe only document identity/readiness, never
native forms or their values; ignore about:blank and the initial editor document.
Coalesce pending events while busy, tolerate temporary same-origin access loss,
and mark row failures explicitly. Status provides an immediate manual check. Clear popup timers and all exports on lifecycle cleanup.
Native Services permissions, popup/clipboard behavior and route compatibility need
sandbox verification.

Connected Environment groups Delivery and Preview key cards before their respective
host fields. Reuse Status card classes and Configured/Not configured presence
states; these key cards do not initiate connectivity probes.

Guided Setup retrieves both Delivery and associated Preview keys and checks the
selected environment grant before saving. Do not make pre-save Delivery/Preview
connectivity calls; validate access through saved native credentials after entry. Cancel only clears the temporary PAT flow; it never writes settings
or native credentials. Description localization uses one `{0}` placeholder for a
Lit-rendered PAT link, never raw HTML. Successful saves retain a two-step handoff:
a Service Credentials table with key-copy/editor links and validation status, then
the MRT variables export. Model refresh failure must preserve this handoff and
warn about stale manual controls without contradicting successful persistence.

Render Guided Setup actions according to flow state rather than relying on hidden
attributes on SLDS buttons. Credential details belong in indicator titles and
accessible labels, without a visible explanatory paragraph in the status cell.
All successful clipboard notifications share the localized Copied! message;
failed copies retain truthful manual-copy guidance.

Contentful creates and deletes Delivery keys with their linked Preview keys. Treat
this as a paired API contract, not an optional Preview selection or separate
missing-key state; operational Management request errors remain shared key-read
failures. After saving, append the Completed marker in the Guided Setup heading
and omit pre-connection PAT instructions. Keep transient-value lifetime guidance
with the common next steps rather than repeating it in the MRT export section.

Keep the transient status live region stable, but render its padded paragraph only
while a message exists. Selection guidance appears only between PAT connection
and saving; post-save next steps have no extra top padding below the heading.
