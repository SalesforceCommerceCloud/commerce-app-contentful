# Picker: Native Platform Pitfalls

Read before changing transport, authorization, CSRF, or breakout dialogs.
Consumer permissions: [Commerce App](../docs/commerce-app.md#grant-the-content-picker-permission).

## Authorization and Session Bootstrap

- Preserve the independent site-specific `contentful-picker` module grant. Native
  Page Designer access does not imply it. Authorization runs before our Script
  adapter; XML display names and menu placement do not confer core permissions.
- Editor initialization runs in a different request context from browser lookups.
  It supplies endpoints, never a usable browser-session token. Obtain a new token
  through the authenticated Session endpoint for each lookup; referrer tokens
  become stale when BM refreshes its session.
- Keep the iframe independent of parent globals and credentials. Its own Session
  request uses the BM browser session. The XHR header/origin checks are a
  cross-origin barrier, not authentication; Search/Assets/Videos still require
  POST/CSRF and module authorization. Do not add CORS or JSONP to token bootstrap.
- Resolve credential ownership from native `Site.getCurrent()`, never request data.
  B2C Commerce IDs are opaque; do not copy the MRT loader's stricter ID grammar into pickers.

## Native UI and Pipeline Behavior

- Native `sfcc:breakout` owns dialog chrome, focus, Apply, and Cancel. Dialog edits
  are staged; only breakout Apply commits them. Do not replace it with a local overlay.
- Frames can use `about:srcdoc`. Resolve protocol-relative assets against inherited
  `window.origin`, not `location.href`; ordinary HTTPS fixtures conceal this failure.
- Direct JSON views must finish with `stop-node`; `end-node` is for helper branches
  returning to a caller. Native `setHttpHeader("Cache-Control", ...)` throws;
  use `response.setExpires(0)`, independently of browser request cache controls.
- Missing saved items invalidate a selection; transient failures must preserve it.
  Preserve the selected video DOM node through redraws so playback is not restarted.

## Verification Boundaries

Fixture coverage must distinguish editor initialization from BM-session requests,
remove parent access, renew tokens, model restricted response headers, and check
pipeline completion. A generic 403 cannot identify permission versus CSRF denial;
only the app's `csrf_invalid` code identifies its explicit CSRF check.
Native module enforcement, iframe focus/CSP, and playback still need sandbox checks.
For message-format pitfalls, see [BM localization](scopes/bm-cartridges.md#localization).
