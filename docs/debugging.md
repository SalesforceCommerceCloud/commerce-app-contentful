# Troubleshooting and logs

[Quick start](../README.md) · [Configuration](configuration.md)

## Start here

| Symptom                          | First checks                                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Unknown `contentful.entryPicker` | BM cartridge path, active code version, and both cartridges deployed together                                                          |
| Picker cannot load items         | Site picker module access, BM space/environment/token, then `contentful.picker.*` / `contentful.service.*` logs                        |
| Picker is empty                  | Published entries in the configured space/environment; picker search is independent of storefront mappings                             |
| Selected content does not render | MRT settings, built/deployed storefront JSON mappings, registered direct-prop renderer, and a route that renders Page Designer regions |
| Connection setting has no effect | Check BM Configuration, selected site and preference synchronization; check the three private MRT secrets separately                   |
| Contentful images are blocked    | Registered CSP contributor and the document’s `img-src` header                                                                         |
| Changes are not visible          | Change picker search; rebuild/deploy mapping edits; allow reference-depth synchronization; check MRT/CDN document cache                |

## Diagnostic reference

The Page Designer integration emits searchable `contentful.*` events. The ECOM
editor and health hook run separately from the SFNext/MRT content loader: inspect
the logs for the runtime where the problem occurs.

| Diagnostic category                                                                   | Events / search filters                                                                                                                                              | Where to access it                                                                                                   |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Page Designer initialization, pagination and result counts                            | `contentful.picker.*`; `siteId`, `contentType`, `skip`                                                                                                               | B2C custom application logs; Log Center for the B2C instance                                                         |
| Governed authoring/health API calls, HTTP failures, framework availability and timing | `contentful.service.*`; service ID `contentful.cda.api`; `httpStatus`, `serviceStatus`, `unavailableReason`                                                          | B2C custom logs plus service-framework logs; BM **Administration → Operations → Service Status** for service metrics |
| Connection health results and exceptions                                              | `contentful.health.*`; `status` (`HEALTHY`, `DEGRADED`, `UNHEALTHY`), `reason` (`health.auth`, `health.rate`, etc.), `stage`                                         | B2C custom logs; merchant-readable status/remediation also appears in the installed app's connection-health UI       |
| Saved selection, runtime configuration, site preferences and renderer registration    | `contentful.selection.*`, `contentful.configuration.*`, `contentful.mappings.*`, `contentful.loader.failed`, `contentful.renderer.*`; `stage`, `entryId`, `renderer` | Local SFNext server terminal or MRT server logs                                                                      |
| Selected-entry fetch, retries, parsing and transformation                             | `contentful.fetch.*`, `contentful.entry.*`, `contentful.mapping.*`; `entryId`, `contentType`, `stage`, `httpStatus`, `attempt`                                       | Local SFNext server terminal or MRT server logs                                                                      |
| React renderer registration/render preparation                                        | `contentful.render.*`; `renderer`                                                                                                                                    | SFNext server logs during SSR; browser Console during hydration/client rendering                                     |
| File copying and installation failures                                                | `contentful.install.*`                                                                                                                                               | Terminal or CI output from `npm run install:storefront`                                                              |

### B2C authoring and health logs

The app uses `dw.system.Logger.getLogger("contentful", "contentful")`: the custom
file prefix and logger category are both **`contentful`**. Look for
`custom-contentful-*.log` in the B2C instance's shared log directory (BM **Administration → Site Development → Development Setup → Log Files**) or search for
`contentful.` in Log Center, narrowing by site ID and the time the editor was opened
or the health check was run. In BM **Administration → Operations → Custom Log
Settings**, configure the `contentful` category at the desired levels. Failures use
ERROR or WARN, successful picker/health outcomes use INFO, and request/page details
use DEBUG. A healthy result is logged on each check rather than tracking status
changes across servers.

The outbound service is **`contentful.cda.api`**. Configure it under BM
**Administration → Operations → Services**. The packaged service has no custom
framework log prefix, so its service files use the default `service-main-*.log`
prefix. Framework categories use `service.contentful.cda.api.*` (including `head`,
`comm`, and `log`); configure the corresponding categories in Custom Log Settings.
Service Status supplies call statistics, while the app's events add operation context.
See Salesforce's [service logging documentation](https://developer.salesforce.com/docs/commerce/pwa-kit-managed-runtime/guide/b2c-webservices.html).

Communication/request-response logging is disabled in the packaged service. It is
not needed for the app-level diagnostics above. If temporarily enabled to investigate
an API response, remember that the existing filter redacts bearer tokens but does not
remove Contentful content from response bodies.

### SFNext / Managed Runtime logs

Use MRT log tailing for a live reproduction, or Log Center for historical searches.
For Log Center, select **Service Type `mrt`**, **Request Type `SSR`**, and the
**Host** matching the target project/environment. Search `contentful.` and narrow
by `entryId`, `renderer`, event name, or the request correlation ID supplied by
SFNext's request-context logger. MRT's Log Center integration must be enabled and
associated with a B2C instance; logs can take time to appear.
See Salesforce's [MRT debugging documentation](https://developer.salesforce.com/docs/commerce/b2c-commerce/guide/debugging.html).

SFNext's application logger supports `MRT_LOG_LEVEL` (or `SFCC_LOG_LEVEL`) values
`error`, `warn`, `info`, and `debug`; the template defaults to `warn` in production.
Use `debug` temporarily for absent mapped fields and successful
renderer preparation. Also adjust the environment's **Runtime Admin → Environment
Settings → Advanced → Log Filtering** so it does not discard the level requested by
the app. Restore the desired operational level after troubleshooting.

Fetch attempt failures include a stage (`fetch`, `response_parse`, or `mapping`),
HTTP status when available, attempt number, and whether another attempt will occur.
Entry and asset requests retry network/JSON failures, HTTP 429 and 5xx. Other HTTP
errors and mapping/adaptation failures stop immediately; HTTP 404/410 report unavailable content.
Exhausted retries return an empty result (`null`); previous successful content is not reused.
Missing mapped fields use DEBUG because they intentionally preserve configured
prop defaults; absent/unmapped entries use WARN. Events contain selected identifiers,
counters, timings, and a safe exception type, never token values, raw exception
messages/stacks, request headers, content labels, prop values, or response bodies.
Framework error logs outside these app diagnostics can have different contents.

### CLI log workflows

The [B2C developer workflow](b2c-development.md#select-a-sandbox) explains private
configuration and instance selection. From this repository root, use the pinned
CLI shortcuts to read this app's custom log stream:

```sh
npm exec -- task logs:ecom -- --instance dev --since 10m --count 100
npm exec -- task logs:ecom:tail -- --instance dev
```

Both select the `custom-contentful` file prefix and filter entries containing
`contentful.`; they include `dist/package/cartridges` for source-path normalization.
A quiet result can mean the relevant BM action has not run or its log level is
filtered out. Enable the desired category levels as described above, then reproduce.
These shortcuts do not enable logging or change instance configuration.

For framework failures outside the app logger, use the CLI explicitly:

```sh
npm exec -- b2c logs get --instance dev --filter error --search contentful --since 10m
npm exec -- b2c logs get --instance dev --filter service-main --search contentful.cda.api --since 10m
```

For a live storefront-server reproduction, configure MRT credentials separately
and select the project/environment explicitly:

```sh
npm exec -- task logs:mrt -- --project YOUR_MRT_PROJECT --environment YOUR_MRT_ENVIRONMENT
```

The MRT shortcut applies the regex `contentful\.`. It streams current application
logs, not historical logs, and does not fetch the browser iframe console. Use Log
Center for historical searches and check the server/environment log filtering
settings when expected events are absent. Stop live streams with Ctrl+C. Review
captured platform/framework logs before sharing; app-level safe diagnostics do not
sanitize other log producers.

The shortcuts only read logs. See the [instance log reference](https://salesforcecommercecloud.github.io/b2c-developer-tooling/cli/logs.html)
and [MRT command reference](https://salesforcecommercecloud.github.io/b2c-developer-tooling/cli/mrt.html)
for additional filters supported by the installed CLI.

### Browser and cache boundaries

Select the editor iframe in DevTools when diagnosing picker requests. Picker
failures appear as localized messages; the picker does not emit console diagnostics.
The picker sends debounced POST requests to `ContentfulPicker-Search` on Business
Manager; it does not make direct Contentful API requests or send browser logs to MRT.
In Network, check that the response is JSON. A login redirect/HTML response indicates
an expired session or incorrect BM routing; reload Page Designer. For 403, check
full site-specific **Content Picker** module access and reload to renew
CSRF. Check the `ContentfulPicker-Session` request first: it must return JSON,
not a login redirect or permission-denied response. Never share or log
session-token responses.

For saved-entry failures, inspect the search request's HTTP status and response
content type in Network. A known JSON rejection from the CAP includes
`code: csrf_invalid`; other 403 responses cannot be attributed to module
permissions versus native CSRF from the status alone. A lookup failure preserves
the selection and keeps input enabled; only initialization failures or Page
Designer's disabled state disable the input. A disabled authoring context can
indicate that Page Designer is read-only.

For token failures, `contentful.picker.csrf_invalid` means the Script helper itself
rejected CSRF and returned 403. A platform CSRF log message or generic lookup
failure alone does not establish the cause of a failed request. Reopen Page
Designer through BM navigation and correlate fresh log timestamps with the request's
status and validation result. Do not disable CSRF or change the
module permission registration to work around pipeline completion errors.

A 502 indicates server-side configuration or Contentful lookup failure; inspect
`contentful.picker.search_failed` and safe service diagnostics. A successful empty
result can mean unpublished content or no text match. The
picker's transient results are separate from storefront loading.
For storefront image failures, inspect the browser Console, Network panel, and
page document's CSP header; blocked `images.ctfassets.net` requests are browser
diagnostics and do not appear as Contentful API fetch failures on MRT. Exceptions
thrown by the chosen React renderer still use SFNext/React's existing error handling.

A successful CAP health check validates only the configured ECOM Delivery connection;
it does not validate Preview access, MRT credentials, entry availability, or the
deployed React registry. Status separately probes Preview when its BM key is
configured; Guided setup can also validate a selected Preview key.
An HTTP 200 storefront response can still omit a component or serve stale content.
Each storefront loader call fetches from Contentful and adapts the response, relying
on Delivery CDN caching for published content. The app has no local content cache
or stale fallback. MRT/CDN cached HTML can still bypass the loader entirely.
Reproduce with an uncached document request or invalidate the page cache when
expecting new server events.

## Contentful region composition

Filter `contentful.region.reference_missing`, `reference_invalid`, and `branch_skipped`
when region content is absent. Check published referenced entries, configured
region paths in the model mappings, and the effective BM reference include depth
(default 3).
`branch_skipped` distinguishes ancestor cycles, depth limits, and node limits.
`contentful.renderer.unregistered` / `loaders_unsupported` can refer to a descendant;
all renderers must be registered and consume direct mapped props.

## Contentful live preview

Optional browser provider events are `contentful.preview.refresh` (debug),
`contentful.preview.sdk_failed` and `contentful.preview.refresh_failed` (warn).
Use the browser console in Contentful's preview iframe; these logs carry no URL,
secret, token or entry payload. MRT continues to emit the existing fetch/mapping/
renderer categories. Preview HTML/data responses must remain non-cacheable.
For 403 authorization, iframe framing, route revalidation and inspector-tag checks,
see [live preview setup and troubleshooting](live-preview.md#troubleshooting).

### Contentful components missing only in Page Designer

Page Designer can load the canvas at `/:siteId/default`. Salesforce's `default`
is a locale sentinel; Contentful rejects it as a locale ID with HTTP 400. The
shared `locale.server.ts` resolver uses the active site's configured default
locale for that sentinel, while explicit storefront locales are passed unchanged.

Filter MRT logs by `contentful.fetch.attempt_failed` and
`contentful.asset.fetch_attempt_failed`. Check `httpStatus`, `locale`, the selected entry or asset ID, and the
space/environment. These loaders return no content after a failed fetch, so the rest of the
Page Designer page can still return HTTP 200. Framework preload warnings and
unrelated missing components should be investigated separately.
