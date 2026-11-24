# Contentful live preview: implementation notes

Applies to `package/storefront-next/src/extensions/contentful/` and
`components/content-preview-provider/`. Consumer adoption steps belong in
`docs/live-preview.md`; read `.ai/scopes/storefront-next.md` for contracts first.

## SDK reuse and data boundaries

- Verified SDK contract: @contentful/live-preview 4.10.26. The lazy runtime wraps
  children in official ContentfulLivePreviewProvider and delegates tag generation
  to useContentfulInspectorMode. The lightweight tagField context keeps SDK imports
  out of ordinary renderer modules; our hook resolves mapped field provenance only.
- Native provider init runs during render; its initialization is synchronous before
  child effects. There is no public React save hook or exported debounce helper.
  subscribeContentPreviewSaves retains only the timer/subscription bridge to router
  revalidation. enableLiveUpdates=true is required even for save-only subscriptions.
- Do not use useContentfulLiveUpdates with mapped renderer props: it requires raw
  CPA data. Save-to-server revalidation is explicitly supported by Contentful's guide.
  Source Maps would require a new encoded-value contract, not merely a tagger swap.
- Source metadata stays alongside props, never in mapped prop values. Defaults are
  untagged. Linked fields resolve actual Entry/Asset owners; nested Region occurrences
  carry contentfulSource independently of authored/generated Page Designer IDs.
- Inspector-enabled SDK save events are filtered by DOM-tagged entry IDs. Empty,
  untagged or linked-only root entries can stop refreshing. Default inspection is off.

## Provider lifecycle

- One SDK instance and one save callback per document: multiple subscriptions replace
  each other, and earlier cleanup can clear the newer one. No SDK destroy API exists.
- Later init calls update some static settings but do not rebuild all SDK objects.
  Require a document reload for locale/origin/inspection changes, rather than adding
  custom reset machinery. Cleanup cancels our timer/subscription only.
- The wrapper accepts an explicit string `targetOrigin` and forwards it to the SDK;
  do not add a hardcoded editor-domain allowlist. The supplied route resolves its
  origin from site preferences and uses it for SDK communication and preview-only
  framing. Preserve authorization and SDK message-origin checks.
- Native provider must wrap rendered children for hook context. Suspense fallback and
  PreviewBoundary preserve content; loading the provider can remount that subtree.
  Consumer effects must be idempotent. Initialization/channel calls are mocked in DOM
  tests, so external Contentful messaging still requires deployed verification.

## Server and CSP boundaries

- Authentication stays on MRT and runs per request; client SDK flags are not authority.
  Preview source data is not cached or served stale. HTML/data response and CDN caches
  are separate. No middleware can protect a response already returned by a CDN.
- The supplied route uses data() response headers and a document headers export,
  metadata no-index and unconditional revalidation. A missing flag is 404; invalid
  access is 403. Root framing middleware remains necessary.
- The SDK CSP resolver has a request-specific API, but reviewed security middleware
  consumes only staticDirectives. Preview origins therefore use our final-response
  adapter after authorization. Contributor factory defaults inactive to guard against
  accidental global registration. Do not globally relax shopper framing.
- Preserve existing frame ancestors, nonce directives, report-only policy and merchant
  CSP sources. Image and preview CSP contributions are separate concerns.
- Retain site-context/data-store middleware. The supplied extension route is merged
  under _empty by SDK flatRoutes and can override an equal base route ID. Overlay
  installation overwrites matching files; never replace consumer routing/root modules.
- The outer MRT preview middleware authorizes before `next()`, but resolves site
  preferences on the outbound path, after downstream site/data-store middleware
  has registered the lazy preference reader. Apply the same settings to returned
  and thrown responses. Lifecycle tests must leave preferences unavailable until
  downstream initialization; an always-populated mock conceals ordering failures.

## Evidence and verification

Existing VM tests cover authorization/response-cache protection/provenance/CSP and route behavior.
Real React tests exercise native provider/hooks, SSR, hydration, fallback and save
cleanup. Consumer builds, CPA save visibility, actual inspector navigation and final
MRT/CDN headers remain deployment checks; do not claim them from unit test success.

Official references:

- https://github.com/contentful/live-preview#react
- https://www.contentful.com/developers/docs/tutorials/preview/live-updates/
- https://www.contentful.com/developers/docs/tutorials/preview/inspector-mode/

## Site-owned preview behavior

The supplied route resolves `contentfulPreviewInspector` (strict boolean, default
false) and `contentfulPreviewEditorOrigin` (optional HTTPS origin) from the current
site's preferences. Blank origin selects EU if either API host is its standard EU
endpoint, otherwise US. BM validates preference input through the ECOM normalizer;
MRT normalizes synchronized preferences with the same contract. MRT forwards only these safe settings after preview
authorization and uses the resolved origin for SDK communication and final-response
CSP merging. Keep ordinary shopper framing unchanged. Reload the preview document
after inspector/origin changes; do not add SDK reset machinery.
