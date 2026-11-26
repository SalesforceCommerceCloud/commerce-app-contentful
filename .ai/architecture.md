# Architecture and rediscovery

Read this for changes crossing runtimes; `.ai/scopes/` owns local constraints.
Consumer setup is in `README.md` and `docs/`; diagnostic operations belong in
`docs/debugging.md`.

## Runtime boundaries

- **BM/ECOM:** `bm_contentful` provides management and Page Designer editors;
  `int_contentful` provides governed Contentful services and the connection-health
  hook. The BM cartridge belongs on the Business Manager path, the integration
  cartridge on the selected site's path. Explicit cross-cartridge imports are
  intentional. `Sites-Site` is platform context, never a merchant site to create.
- **Picker:** initialization supplies endpoints, not credentials. The iframe uses
  the authenticated browser BM session, a separate token bootstrap and module
  authorization. Read [picker access contracts](page-designer-picker.md) before
  transport/access changes. Selection saves `{ entryId }` or `{ assetId }`, or null.
- **MRT:** Page Designer adapters unwrap selections and delegate to shared
  `loadContentfulEntry`, `loadContentfulImage` and `loadContentfulVideo` server
  helpers. Consumer routes call these APIs with string IDs and pass returned data
  to components. JSX does not fetch content. Consumers own routing/failure policy.
- **Rendering:** entry mappings produce JSON props and explicit bounded regions.
  Use the generated Storefront Next registry, with an undecorated root renderer and native
  Region descendants. Renderers receive direct props; do not invoke their loaders.
  Preserve outer Page Designer identity and occurrence-scoped embedded IDs.
  See [mapping notes](contentful-mapping-notes.md).
- **Assets:** images/videos use published Delivery assets independently of entry
  mappings and preview. Native asset delivery supplies original files, without
  generated video variants/posters/captions or embargoed-asset signing.

## Configuration, privacy and caching

Non-secret connection/rendering settings are BM site preferences synchronized to
MRT. Only `CONTENTFUL_CDA_TOKEN`, `CONTENTFUL_PREVIEW_TOKEN` and
`CONTENTFUL_PREVIEW_SECRET` use private MRT environment variables. BM saves never
deploy MRT secrets. ECOM reads Delivery/Preview tokens from CAP-installed
`contentful.<site ID>.delivery` / `.preview` service credential passwords, selected
from the trusted site. Guided setup never writes API tokens to preferences or
credentials; it exports newly discovered values for native Password entry and MRT.
The preview access secret exists only as MRT’s `CONTENTFUL_PREVIEW_SECRET`;
Configuration provides setup instructions and never accepts, stores or exports it.
Never introduce browser connection configuration, public
credentials or non-secret environment aliases.

`model-mappings.server.ts` exclusively imports storefront
`config/model-mappings.json`; `mappings.ts` is canonical. The shared ECOM integration owns no storefront mappings or rendering configuration.
There are no implicit defaults: `{}` disables all models. The explicit Vite plugin
checks structure and generated registration at fresh startup/build; renderer
prop/loader contracts and deployment still need separate verification.

Resolve locale from the request site's Storefront Next context, including its `default`
sentinel; only authorized entry preview may override it. Entry/asset loaders fetch
on every call, relying on Delivery CDN caching. Do not add process-local content
caches or stale fallback. Exhausted retries return null. MRT/CDN HTML caching is
separate and can bypass loaders entirely.

The on-demand CAP health hook checks Delivery only. BM Status additionally probes
configured Preview credentials; neither proves MRT configuration or rendering.
Configuration writes are selected-site, validated, atomic and POST/CSRF protected.

The supplied preview route uses the current site's `contentfulPreviewInspector`
(default false) and optional `contentfulPreviewEditorOrigin` preferences. Blank
origin selects the standard US/EU editor from the API hosts; custom HTTPS origins
are allowed. Settings govern SDK communication and preview-only framing. Preview is a separate authorized extension route with server-only drafts and
uncached HTML/data responses. Its request-specific framing policy must not relax
ordinary shopper routes. The browser SDK handles inspector tags; save events cause
server revalidation rather than patching mapped props. Read
[preview notes](contentful-live-preview.md).

## Assembly and integration

`src/package/cartridges/` and `package/` are source inputs. `npm run build`
assembles the complete CAP in `dist/package/`; `npm run package` creates its ZIP.
Never install/package the repository root or incomplete input directory. Tests,
development dependencies, type caches and repository guidance stay outside the CAP;
portable Contentful skills intentionally ship in the storefront overlay.

`package/commerce-app.json` uses `content-management`, aligned with
`sfcc.app.content-management.checkConnectionHealth`. Local validation cannot
establish target-instance domain support or installation acceptance.

The storefront copy helper merges the overlay into an existing Storefront Next checkout.
It overwrites matching files, including mappings, without editing consumer Vite or
security middleware. Explicitly register the mappings plugin and CSP contributor,
install dependencies, generate metadata/registry and build the consumer storefront.
Server-side Contentful API requests do not require browser `connect-src` changes.

The separate About Us/home demo routes preserve native routes and Contact. Their
source comments own Commerce streaming/identity contracts;
`docs/contentful-demos.md` owns setup. No scheduled synchronization job is installed.

Preserve `contentful.*` event families and safe metadata. Never log credentials,
content, headers or raw upstream errors. Find event producers through
`scripts/diagnostics.ts` in cartridges and extension logger calls; a healthy ECOM
probe or HTTP 200 page does not establish fresh mapped MRT content.

## Storefront extension boundaries

Keep Business Manager configuration, pickers, governed services and diagnostics
independent of storefront rendering. Storefront adapters own their routing,
mappings, presentation and caching policies, consuming shared configuration and
services through explicit module contracts. Keep new rendering implementations
inside their own adapter rather than adding dispatch to shared BM or service code.
