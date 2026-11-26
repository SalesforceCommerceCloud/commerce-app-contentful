# Live Preview: Non-Obvious Constraints

Consumer setup: [Live Preview](../docs/live-preview.md).

## SDK Lifecycle

- Keep save-to-server revalidation, not `useContentfulLiveUpdates` on mapped props:
  that hook expects raw CPA data. Source Maps would also require a different data contract.
- SDK 4.10.26 requires `enableLiveUpdates=true` even for save-only subscriptions.
  Inspector-enabled saves are filtered by DOM-tagged entry IDs, so empty, untagged,
  or linked-only parents may stop refreshing. This is why inspection defaults off.
- Use one provider/save subscription per document. Subscriptions replace each other;
  an earlier cleanup can clear a newer one. There is no public destroy API, and
  later init calls do not rebuild every SDK object. Reload for locale/origin/inspector
  changes; do not add reset machinery based on partially mutable SDK state.
- Provider initialization precedes child effects. Lazy loading may remount the subtree;
  consumer effects must be idempotent. Mocked messaging does not verify real editor behavior.

## Middleware Ordering

- The reviewed security middleware consumes only static CSP directives. Preview
  framing therefore uses an authorized final-response adapter; do not globally
  register the preview contributor. Preserve merchant ancestors, nonces, and report-only policy.
- Authorize before `next()`, but resolve site preferences on the outbound path,
  after downstream site/data-store middleware installs its lazy reader. Apply the
  same settings to returned and thrown responses. Tests must leave preferences
  unavailable until downstream initialization; eager mocks hide ordering failures.
- Root framing middleware remains necessary despite the route's no-store headers.
  No middleware can protect a response already returned by a CDN.
