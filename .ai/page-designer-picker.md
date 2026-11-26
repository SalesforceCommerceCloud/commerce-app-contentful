# Page Designer picker: request and access contracts

Read this before changing picker transport, BM endpoints, permissions or CSRF.
Consumer role setup is in [Business Manager](../docs/commerce-app.md#grant-the-content-picker-permission);
symptoms and safe diagnostic handling are in [Debugging](../docs/debugging.md#browser-and-cache-boundaries).
Keep this note aligned with the implementation; it documents platform boundaries,
not an alternative authentication mechanism.

## Authentication, authorization and CSRF are separate

| Concern           | Owner and current contract                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Authentication    | Native BM routing recognizes the browser's existing logged-in session cookies. The iframe sends same-origin cookies automatically; app JavaScript never reads cookies or supplies a BM password/API token.                           |
| Authorization     | `bm_extensions.xml` registers the entire `ContentfulPicker` pipeline under the site-specific `contentful-picker` menuaction. Start, Session and Search require full **Content Picker** module access for the selected merchant site. |
| CSRF              | Session generates a token in the browser's BM session. Search requires POST and explicitly calls `CSRFProtection.validateRequest()`. A CSRF token does not grant login or module access.                                             |
| Contentful access | ECOM reads the selected site's Delivery API key, then calls the governed service. BM session/CSRF tokens are never forwarded to Contentful. Contentful keys never reach the picker.                                                  |

Authorization is enforced by the platform before our standalone Script adapter;
there is no JavaScript role-name check in `picker.ts`. Keep both actions
registered under the module, never `NoPermissionCheck`. An existing author role
can receive this module grant; a new role is unnecessary. Page Designer access
alone does not grant it. Configuration/Status permissions are separate.

The XML `<name>` is a display label, not a permission reference. `menupath` controls
placement; renaming it or the label does not inherit a core module's authorization.
Do not replace the selected permission model with native Page Designer permission
inheritance merely because a public sample uses a different registration pattern.

The same action has an exec destination, `ContentfulPicker-Start`, linking to
content models in the selected site's configured Contentful space/environment.
It makes no Contentful API request. Keep its ID stable; removing exec alone does
not hide the menu action. Its Roles
& Permissions link does not grant administration rights. Picker search covers all
published entries, independent of storefront mappings. Labels use Contentful
`displayField`, with entry ID fallback; storefront mappings do not control these labels.

## Per-lookup request sequence

1. Editor `init` provides HTTPS Session/Search URLs and the CSRF parameter name.
   It generates no token and passes no connection credentials or entry catalog.
2. The iframe verifies both endpoints match its inherited `window.origin`, then
   GETs `ContentfulPicker-Session` with `credentials: "same-origin"`,
   `cache: "no-store"`, `redirect: "error"` and
   `X-Requested-With: XMLHttpRequest`. BM applies session authentication and module
   authorization. `sessionToken()` requires GET and that header, and returns
   `{ name, token }` from `CSRFProtection` in this actual BM session.
3. The iframe validates the JSON token response, then uses its own XHR to POST
   query/entry ID/offset and the token in the form body to `ContentfulPicker-Search`.
   Same-origin XHR includes the BM cookies. Search independently requires POST,
   validates CSRF and resolves the merchant site through `Site.getCurrent()`.
   Never accept a browser-supplied site ID as the authority for service credentials.
4. ECOM performs exact-ID lookup, text search across published entries or the
   bounded recent listing, returning safe `{ id, contentType, label }` summaries,
   pagination and an ID/name dictionary for types in the returned entries. The
   browser retains those names for display headings. Schema metadata stays on ECOM; name
   failures fall back to IDs without failing the entry lookup.
   Saved-entry hydration and search pagination use the same two-request sequence.
   Restoring an already loaded recent list uses editor memory and makes no request.

The Session header is a browser cross-origin request barrier, not authentication:
a foreign origin would require a CORS preflight for this non-simple header.
The endpoint grants no CORS access and supports no JSONP; retain those constraints.
It changes no business data and deliberately cannot require the token it bootstraps.
Search still validates its token. A new token is obtained for every lookup rather
than cached across BM session refreshes. Never persist/log tokens or full request
URLs/bodies, include them in component attributes, or reuse referrer query tokens.

The BM endpoint parses native HTTP parameters once and rejects invalid pagination
or simultaneous saved-ID/text-search requests before calling a service. Services
trust those parameters. IDs remain opaque, with no local character/length grammar;
URL construction handles encoding separately. Provider-returned entry/type IDs are
preserved rather than filtered by a second ID policy.

## Platform discoveries and approaches to avoid

The standalone image picker uses a registered custom-editor dependency opened
with `sfcc:breakout` (`type: "modal"`). Page Designer owns the modal shell,
Apply/Cancel and focus management; do not build an iframe-local overlay. The
dialog stages `{ assetId }` using its own value/validity events; the property
editor commits only the `sfcc:breakoutApply` callback. Search/hydration use
`ContentfulPicker-Assets` under the same module, Session bootstrap and POST/CSRF
rules. Image summaries include only safe published image metadata/URLs; no
mapping or entry filter applies. Trust the Delivery collection and MIME query contract;
skip assets without a file URL. Preserve provider URLs and let browser resolution/CSP
govern loading. Parse only to add thumbnail transformations, falling back on parse failure.
Apply thumbnail transformations to eligible API-returned images without a hostname
allowlist; Contentful documents Images API parameters on returned asset URLs.
Keep thumbnail/storefront transformation formats aligned: JPEG (`image/jpeg` or
`image/jpg`), PNG, WebP, GIF, AVIF and TIFF. Unsupported formats still display unchanged. Keep no-referrer thumbnails. Signed URLs can pass
through, but this app does not generate signatures. Native shell layout/focus/CSP still require
browser/sandbox verification.

The video picker uses the same native modal and shared browser implementation,
with `contentful.videoPicker`/`videoDialog` definitions and the secured
`ContentfulPicker-Videos` endpoint. The service queries `mimetype_group=video`;
`mediaType: video` selects labels and metadata-only result cards. Preview only the selected
original file; reuse its video element across redraws to preserve playback. Both
image/video endpoints retain the same module grant, session bootstrap and POST/CSRF
checks; neither changes the native asset publishing state.

- Editor `init` supplies routing and configuration, never a browser-request CSRF
  token. The iframe obtains each token through the app's authenticated Session endpoint.
- Keep the editor independent of parent-window globals, transport and token state.
  Use the editor's own fetch/XHR and Session endpoint; do not bypass iframe boundaries.
- Referrer tokens are snapshots; BM can refresh the live session/token without
  changing the referring URL. Copying a referrer token is not reliable renewal.
- Support editor frames whose document URL is `about:srcdoc`. Resolve
  protocol-relative asset URLs against the inherited `window.origin`, never
  `location.href`; `about:srcdoc` is not an HTTP URL base. Keep fixtures for this
  case so valid asset URLs are not rejected as malformed responses.
- Finish the app's direct JSON view branches with `stop-node`. Keep `end-node`
  for helper branches that return to a pipeline caller. Preserve the endpoint
  completion checks in the pipeline fixtures and repository validator.
- Script API response headers are restricted: `setHttpHeader("Cache-Control", ...)`
  throws. Use `response.setExpires(0)`. Browser request cache controls are distinct.
- Public picker examples establish the general BM-endpoint/module pattern, not
  proof of working current sandbox transport or CSRF behavior. Prefer actual
  platform behavior and this implementation's tested request contracts.

## Rediscovery and verification

Paths below are relative to `src/package/cartridges/bm_cartridges/bm_contentful/cartridge/`:

- `experience/editors/contentful/entryPicker.ts`: REST initialization/configuration.
- `static/default/experience/editors/contentful/transport.js`: shared endpoint origin
  validation, token bootstrap, cancellable lookup XHR and safe request diagnostics.
  All editor definitions load this resource before their editor script. Each iframe
  creates a transport per configuration; endpoints are snapshotted and tokens are
  obtained afresh for each lookup. Resource-specific item checks remain in each editor.
- `static/default/experience/editors/contentful/entryPicker.js` and `assetPicker.js`:
  entry result validation, media presentation, selection state and stale-response guards.
- `bm_extensions.xml`: platform authorization registration.
- `pipelines/ContentfulPicker.xml`: secure Session/Search starts and stop nodes; Start renders the summary template.
- `scripts/contentful/PickerSession.ts`, `PickerSearch.ts`: standalone adapters.
- `scripts/picker.ts`: `sessionToken` and shared `prepareLookup` checks for the
  entry `search` and image `assets` endpoints.

Use the public [Page Designer documentation](https://developer.salesforce.com/docs/commerce/b2c-commerce/guide/b2c-dev-for-page-designer.html)
and the CAP modules and fixtures listed above to review these integration boundaries.

Run `npm test` (which builds first). `tests/cartridges/bm_contentful/entry-picker-*.test.cts` exercises actual browser/adapter/
service code with mocked B2C APIs and Contentful. Keep fixtures that distinguish
editor initialization from authenticated browser requests, remove parent-window
access, and cover token bootstrap failure, renewal, restrictive headers and pipeline completion. Passing tests do not prove native module enforcement.
Transport or access changes need a focused sandbox check with an authorized author,
a logged-out session and a role lacking the picker grant for the selected site.
A generic 403 cannot distinguish permission denial from native CSRF rejection;
the helper's own CSRF rejection uses `code: "csrf_invalid"` and the safe diagnostic
`contentful.picker.csrf_invalid`. Browser bootstrap failures log only stage `session`.

Editor UI messages come from BM resource bundles via the server initializer's
`configuration.localization` HashMap and UI locale. `localization.js` precedes
transport/editor resources. Use full resource messages per media kind, CLDR count
categories and literal numbered browser placeholders, with text-only DOM insertion.
Do not use Contentful content locale to select the editor UI language. Native
breakout dependencies initialize their own message configuration; Apply/Cancel
chrome remains host-owned. See [BM localization guidance](scopes/bm-cartridges.md#translation-resources) for translation paths.
