# Configuration and storefront setup

[Quick start](../README.md) · [Model mappings](model-mappings.md) · [Troubleshooting](debugging.md)

Configure one connection per Business Manager site. Non-secret preferences
synchronize to SFNext; API keys must be configured separately for ECOM and MRT.
Entry mappings remain in [storefront JSON](model-mappings.md).

## Business Manager connection

Select the target site and open **Merchant Tools → Contentful → Configuration**.
Connection administrators need the site's full **Configuration** module access;
entering native credential passwords also requires Services administration access.
See [role permissions](business-manager.md#enable-access).

### Guided Setup

1. Use the PAT link in the instructions to create or retrieve a Contentful personal
   access token. Enter it, choose the US or EU region, and connect. The app only
   reads Contentful; it does not create content or API keys. The PAT needs access
   to the target space and its keys. If the temporary session expires after
   15 minutes, reconnect.
2. Select a space, a Delivery API key, and an environment or alias explicitly
   enabled for that key. If an expected environment is absent, check the key's
   grants in Contentful. Choose **Save** to persist the non-secret connection.
3. In the displayed **Service Credentials** table, copy each discovered key and
   use its link to open the native credential editor. Set the **Password** field
   and save. Delivery and Preview credentials are separate. The table checks
   connectivity after editor loads/closure; use **Contentful → Status** to check manually.
4. Copy the **Managed Runtime Environment Variables** snippet and apply it to the
   associated deployed MRT environment. BM does not deploy these secrets. The
   discovered keys and snippet disappear on navigation/reload; reconnect to retrieve
   them again. Never commit them to source control.

The PAT is temporary and is not saved as a site preference or exported to MRT.
Cancel clears the setup session without changing the connection. The app does not
revoke PATs; manage them in Contentful.

### Manual settings

Expand **Connected Environment** to enter or adjust connection settings and follow
its native credential links to set API keys. **Content Retrieval** contains
reference depth, retries and timeout; **Live Preview** contains inspector and
editor-origin options described below.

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

### Credentials and multiple sites

The CAP provisions instance-wide credential records named
`contentful.<site ID>.delivery` and `contentful.<site ID>.preview` for each site.
Enter passwords in **Administration → Operations → Services → Credentials** or
follow the Configuration page's native links. Saved passwords cannot be read back
through this app. MRT cannot read them; use its separate environment variables.

CAP uninstall cleanup runs only when the last site is removed. Credential pairs
for sites removed earlier can remain. After confirming that a site no longer uses
them, delete those pairs manually in **Services → Credentials**. Do not remove
credentials still used by another site.

The CAP health hook checks Delivery access to content types; an empty collection
is healthy. BM Status also checks Preview when configured. Neither validates MRT
credentials, mappings, renderers or deployed pages.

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

Keep SFNext's site-context and lazy data-store middleware enabled, with site
context first. Non-secret Contentful environment-variable overrides are not
supported. For local development, connect the standard data store to the selected
BM site; only secrets belong in the local `.env`.

Content uses the active SFNext site locale. Page Designer's `default` sentinel
resolves to that site's configured default locale. No BM locale mapping is required.
Missing or invalid locale context prevents loading. Authorized Live Preview may
supply `cf_locale`; otherwise it uses the active storefront locale.

Preference changes can take up to five minutes to synchronize. Cached page
responses can delay visible changes further. Missing preferences use documented
optional defaults, but a missing Space ID prevents Contentful loading. Invalid
retry/timeout values use their bounded defaults. Invalid locales prevent loading. API hostnames are configurable without a domain
allowlist; enter a hostname without a scheme or path.
See [Salesforce's MRT Data Store guide](https://developer.salesforce.com/docs/commerce/b2c-commerce/guide/sfnext-mrt-data-store.html).

Each entry/image/video loader call fetches from Contentful; published content relies on
its Delivery CDN. There is no app-level content cache.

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

**Contentful Image** always resolves published Delivery assets, including during
entry preview, and needs no model mapping. The app does not generate embargoed-asset
signatures. Browser CSP must permit the actual media origins; extend the supplied
contributor for custom origins.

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

Registration is explicit: copying the overlay does not activate the contributor.
Your SFNext SDK must export `CspContributor` and accept contributors in
`createSecurityHeadersMiddleware`.

Contentful API requests run server-side and require no browser `connect-src` changes.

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

Follow [Live Preview setup](live-preview.md) for the preview middleware,
request-specific framing CSP, SDK configuration and Contentful preview URLs.
Register preview middleware before security headers; do not register the preview
CSP contributor in the static media contributor list. Preview HTML and data
responses must remain uncached. The supplied route is discovered on rebuild;
SDK installation and middleware registration are explicit setup steps.
