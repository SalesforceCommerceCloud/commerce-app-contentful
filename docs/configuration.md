# Configuration and storefront setup

Use [Guided Setup](guided-setup/README.md) as the preferred connection setup path:
connect to Contentful, select a space, its Delivery key and an enabled environment
or alias, validate and save, then
set the native service credential passwords and apply the generated MRT secrets snippet. This configures one site connection for
both the design tools and storefront; non-secret settings synchronize from BM.
The tables below describe the shared settings and separately stored secrets.

[Quick start](../README.md) · [Model mappings](model-mappings.md) · [Troubleshooting](debugging.md)

## Business Manager connection

The [Contentful management module](business-manager.md) provides site-specific
Status, Configuration and Content Picker pages. Select the target site and open
**Merchant Tools → Contentful → Configuration**. Start with **Guided Setup** to
discover and validate the connection. For manual configuration or later edits,
expand **Connected Environment**. **Live Preview** below it explains MRT secret setup and controls preview behavior; reference depth and retry/timeout settings are under
**Content Retrieval**. Connected Environment links to the site’s native service
credentials; API keys are entered in those credentials’ Password fields. Mappings live in the
[storefront JSON file](model-mappings.md), separate from BM preferences.

Business Manager is the source of non-secret settings for both ECOM and MRT.
The Configuration page uses these fields:

| Setting                | Required             | Default                 | Applies to                                                                                                                        |
| ---------------------- | -------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Space ID               | Yes                  | None                    | ECOM and MRT; `contentfulSpaceId`.                                                                                                |
| Delivery API key       | Yes for design tools | None                    | ECOM only; Password of `contentful.<site ID>.delivery`.                                                                           |
| Environment            | No                   | `master`                | ECOM and MRT; `contentfulEnvironment`.                                                                                            |
| Delivery API host      | No                   | `cdn.contentful.com`    | ECOM and MRT; `contentfulHost`. Supports custom endpoints; use `cdn.eu.contentful.com` for EU residency.                          |
| Preview API host       | No                   | Matches Delivery region | Status checks and authorized MRT live preview; `contentfulPreviewHost`. Supports custom endpoints.                                |
| Preview API key        | No                   | None                    | Status connectivity; Password of `contentful.<site ID>.preview`. Does not configure MRT credentials.                              |
| Reference depth (0–10) | No                   | `3`                     | Storefront entry includes; `contentfulReferenceDepth`. Region rendering remains bounded to eight edges and 100 entries.           |
| Retries (0–3)          | No                   | `2`                     | Storefront entries, images and videos; `contentfulFetchRetries`. Additional attempts for network/JSON failures, HTTP 429 and 5xx. |
| Timeout (1–30000 ms)   | No                   | `4000`                  | Storefront entries, images and videos; `contentfulFetchTimeoutMs`. Timeout for each attempt. ECOM uses its service profile.       |

The CAP provisions both credential records per site. Guided Setup displays only
newly discovered tokens, with copy buttons and native editor popup links. Closing
an editor triggers the Status probe and shows a green check only for a successful
Contentful collection response. Manual setup uses the native links in Connection
details. See [credential setup and lifecycle](guided-setup/README.md#multiple-sites-and-credential-lifecycle).
MRT has no access to ECOM service credential passwords, so configure its environment
variables separately.

The CAP connection-health hook checks only the configured Delivery host, key and
environment for access to content types; an empty collection is healthy. The Status
page independently lists Delivery and Preview results, probing Preview only when
its key is configured. Neither validates mappings, renderer compatibility or MRT credentials.

## Preview access secret

Generate a long random value (for example, `openssl rand -hex 32`) distinct from
Contentful API keys. Set it directly as **`CONTENTFUL_PREVIEW_SECRET`** in each
associated MRT environment and in your storefront's local `.env` for development.
Use the same value in the Contentful preview URLs. See
[Live Preview setup](live-preview.md) for the URL format.

**Configuration → Live Preview** displays these instructions; Business Manager
does not accept, store or export this secret. To rotate it, update MRT and the
corresponding Contentful preview URLs together.

## MRT connection and optional settings

Only these three Contentful secrets are read from private MRT environment variables:

| Setting                     | Required         | Purpose                                                                    |
| --------------------------- | ---------------- | -------------------------------------------------------------------------- |
| `CONTENTFUL_CDA_TOKEN`      | Yes              | Delivery API token for published entries, images and videos.               |
| `CONTENTFUL_PREVIEW_TOKEN`  | For live preview | Preview API token for authorized draft access. No Delivery-token fallback. |
| `CONTENTFUL_PREVIEW_SECRET` | For live preview | Separate private access secret for authorizing preview requests.           |

After Guided Setup saves the connection, copy its **Managed Runtime Environment Variables**
snippet and apply it to the associated deployed environment. Alternatively, set
secrets manually in Runtime Admin. Use a local `.env` for development. ECOM service credentials are separate from MRT and
cannot provide its environment variables. Do not store secrets in plain-text preferences.

MRT entry/image/video server loaders read the current site's synchronized preferences
through `getSitePreferencesLazy(context)`. Keep the template's site-context and
lazy data-store middleware enabled, with site context first. The server resolver
uses these preferences directly; there are no non-secret Contentful environment
variable overrides. Model mappings remain storefront-owned JSON.

Entry, image and video loaders take the active locale from SFNext's site context via
`getContentfulLocale(context)` and send that identifier as Contentful's `locale`
query parameter. The resolver reads SFNext site context; Page Designer's `default`
sentinel resolves to the current site's configured default locale. It never sends
`locale=default` to Contentful. No locale setting or identifier mapping is required in BM or MRT.
For authorized live preview, `cf_locale` overrides the active storefront locale;
without it, the active locale is used. Missing or invalid locale context prevents
loading instead of choosing a different language. Keep site-context middleware
enabled for both shopper routes and the supplied preview route.

The preference object and credentials remain server-only: loaders return mapped
content/image/video props and, for authorized preview, its enabled/locale state
and the safe inspector/editor-origin settings.
They do not return the configuration object or BM password fields.
Live preview requires per-request authorization; health checks use Delivery only.

Preference changes can take up to five minutes to synchronize. Cached page
responses can delay visible changes further. Missing preferences use documented
optional defaults, but a missing Space ID prevents Contentful loading. Invalid
retry/timeout values use their bounded defaults. Invalid locales prevent loading. API hostnames are configurable without a domain
allowlist; enter a hostname without a scheme or path.
See [Salesforce's MRT Data Store guide](https://developer.salesforce.com/docs/commerce/b2c-commerce/guide/sfnext-mrt-data-store.html).

Each entry/image/video loader call fetches from Contentful; published content relies on
its Delivery CDN. There is no app-level content cache. For local development,
configure the storefront's standard data-store access to the selected BM site;
Contentful connection values are not supplied through a second local `.env`.

A local `.env` does not configure deployed MRT. From the consumer storefront root:

```sh
b2c mrt env var push --file .env --project YOUR_MRT_PROJECT --environment YOUR_MRT_ENVIRONMENT
```

## Storefront build and registration

Run `npm run install:storefront -- /path/to/sfnext-repository` from the CAP root.
The command copies the complete `package/storefront-next/` overlay, including
hidden skill directories, into the destination repository. Matching files are
overwritten and unrelated files are retained. Review the destination Git diff and
restore custom `src/extensions/contentful/config/model-mappings.json` from version
control before validation/rebuilding.

Install `@contentful/live-preview@^4.10.26` in the storefront and commit its lockfile.
The supplied route requires this build dependency even if preview access is not
configured. SDK loading is deferred for ordinary shoppers.

### Register mapping validation

The overlay supplies `vite-plugins/contentful-mappings.ts`. In the storefront
`vite.config.ts`, add this import and append `contentfulMappings()` to the existing
`plugins` array, retaining the other plugins and their configuration:

```ts
import { defineConfig } from "vite";
import { contentfulMappings } from "./vite-plugins/contentful-mappings";

export default defineConfig({
  // Keep the existing configuration.
  plugins: [
    // Keep the existing plugins here.
    contentfulMappings(),
  ],
});
```

The plugin validates mapping structure and checks mapped renderer IDs against
`src/lib/page-designer/static-registry.ts` on each fresh development startup and
build. Keep SFNext's standard registry generation enabled; no extra plugin ordering
or validator dependency is required. An unavailable renderer stops startup/build
with the model and renderer in the error.

Each mapped component must have `@Component` metadata and appear in the generated
registry. An explicit empty mapping (`{}`) disables all models. Restart development
after mapping edits, then build/typecheck and deploy. Validation does not establish
Contentful schemas, mapped prop compatibility, renderer loader eligibility or
deployment correctness.

Regenerate the static component registry and cartridge metadata through the consumer
SFNext build / `cartridge:generate` workflow. Confirm `Content.contentfulContent`,
`Content.contentfulImage`, and `Content.contentfulVideo` are registered with their server loaders. Keep generated ECOM definitions aligned with the
CAP's shipped definitions. Use a route that renders Page Designer regions, then
build/typecheck and deploy the consumer storefront normally.

## Allow Contentful images

The standalone **Contentful Image** component uses the same private connection
settings and image CSP contributor as entry-based rendering. It resolves published
assets through the Delivery API even when entry preview is enabled. It requires no
model mapping. The picker accepts HTTP(S) and protocol-relative image URLs without
a host allowlist, preserving existing queries and fragments. It does not generate
signatures for embargoed assets. Browser CSP must permit the actual image hosts;
extend the storefront CSP contributor for regional or other delivery origins.

Contentful images are served from `https://images.ctfassets.net` and
`https://images.eu.ctfassets.net` for EU spaces. The installation
script copies `src/extensions/contentful/lib/csp.server.ts`, which
exports `createContentfulCspContributor()`. This contributor adds both origins to
`img-src` while retaining the storefront's existing CSP directives and sources.

The same contributor also allows video delivery through `media-src` for
`videos.ctfassets.net`, `assets.ctfassets.net`, `downloads.ctfassets.net` and their
EU equivalents. Register it once for both media types. Add any additional actual
video/caption origins explicitly; poster images still need their own `img-src`
origin; both standard Contentful image origins are included by default. See
[video setup](contentful-video.md#csp-captions-and-verification) for captions and CORS.

Register it once in the destination storefront's
`src/middlewares/security-headers.server.ts`. Add this import:

```ts
import { createContentfulCspContributor } from "@/extensions/contentful/lib/csp.server";
```

Append the contributor to the existing array passed to
`createSecurityHeadersMiddleware`, retaining all existing contributors:

```ts
const contributors = [
  // Keep the storefront's existing contributors here.
  createContentfulCspContributor(),
];

middleware = createSecurityHeadersMiddleware(config.security?.headers ?? {}, contributors);
```

The contributor is active whenever registered and runs at server startup. The
installation script copies its module but does not edit the storefront's middleware.
CAP installation does not register it automatically;
copying the file alone does not activate it. This approach requires an SFNext SDK
version that exports `CspContributor` and accepts contributors in
`createSecurityHeadersMiddleware`.

No additional `config.server.ts` modification is needed for this origin when the
contributor is registered. Existing custom security configuration remains in effect.
Contentful API requests run server-side and do not
require browser `connect-src` changes.

Build and redeploy the storefront. In browser DevTools, inspect the page document's
`Content-Security-Policy` response header and confirm that `img-src` includes the
Contentful origin. If the old policy persists, invalidate the MRT/CDN page cache.
See Salesforce's [Security Response Headers documentation](https://developer.salesforce.com/docs/commerce/pwa-kit-managed-runtime/guide/sfnext-security-headers.html).

## Manual ECOM deployment

Build with `npm run build`, then use
`npm exec -- b2c cap install ./dist/package --site-id YOUR_SITE_ID`. For a manual deployment,
import the metadata and services under `dist/package/impex/install/` (relative to the repository root).
Deploy both compiled cartridges from `dist/package/cartridges/` into the same active code version and assign these paths:

| Cartridge        | Path assignment        |
| ---------------- | ---------------------- |
| `int_contentful` | Target storefront site |
| `bm_contentful`  | Business Manager       |

The site cartridge need not also be assigned to BM; the editor explicitly imports
its shared service. See [troubleshooting](debugging.md) for registration failures.

## Contentful live preview

The selected site's **Live Preview** section controls the supplied Storefront Next
preview route. **Enable inspector mode** is a boolean toggle,
defaulting to off. **Contentful editor origin** is optional text: blank selects
the standard EU editor when the Delivery or Preview host is the standard EU
endpoint, otherwise the US editor. An explicit value must be an HTTPS origin
without credentials, a path, query or fragment. Custom origins are supported and
used for SDK communication and preview framing. Settings are independent per site;
Storefront Next reads their synchronized values.
Reload preview after changing them and allow MRT synchronization to finish.
The preference does not enable draft access or replace the preview secret/token.

Preview framing has its own `createContentfulPreviewCspContributor` in
`src/extensions/contentful/lib/preview-csp.server.ts`. Unlike the image
contributor, it is consumed by the authorized `contentPreviewMiddleware`; do not
register it in the boot-static security contributor list. Configure the middleware
before `securityHeadersMiddleware` as shown in [preview setup](live-preview.md#register-preview-middleware).
It also handles `X-Frame-Options` and response caching. No global Contentful framing
overrides in `config.server.ts` are required.

For optional draft previews, save-based refresh and field inspection, follow
[the live preview guide](live-preview.md). Consumer middleware must protect preview
HTML/data responses from caching.

The preview route is supplied in `src/extensions/contentful/routes/`; SDK `flatRoutes()`
discovers it on rebuild. No manual preview route creation is needed. Root preview
middleware and SDK installation remain explicit setup steps.
