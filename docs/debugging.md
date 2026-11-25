# Troubleshooting and logs

[Quick start](../README.md) · [Configuration](configuration.md)

## Start here

| Symptom                          | First checks                                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Unknown `contentful.entryPicker` | Active code version, BM cartridge path and both cartridges installed.                                                                       |
| Picker cannot load content       | Site-specific Content Picker permission, connection settings and saved service credentials. Reopen Page Designer if the BM session expired. |
| Picker is empty                  | Content must be published in the configured space/environment. Picker search does not depend on storefront mappings.                        |
| Selected content does not render | MRT environment variables, deployed model mappings, registered renderer and a page/route that renders the component.                        |
| Connection setting has no effect | Selected BM site, saved Configuration and preference synchronization. Verify MRT secrets separately.                                        |
| Images or video are blocked      | Registered media CSP contributor and the document's `img-src` / `media-src` policy.                                                         |
| Changes are not visible          | Rebuild/deploy mapping changes; check Contentful publication, preference synchronization and MRT/CDN page caching.                          |

See [Business Manager](business-manager.md) for permissions and
[Live Preview troubleshooting](live-preview.md#troubleshooting) for preview access,
framing and refresh problems.

## Diagnostic reference

Use logs from the runtime where the failure occurs:

| Area                            | Search filters                                                                              | Where                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| BM pickers and API calls        | `contentful.picker.*`, `contentful.service.*`                                               | B2C custom application logs / Log Center.                              |
| Connection health               | `contentful.health.*`                                                                       | B2C logs and the app's connection-health result.                       |
| Guided Setup                    | `contentful.setup.*`, service `contentful.management.api`                                   | B2C logs and Service Status.                                           |
| Storefront loading and mappings | `contentful.fetch.*`, `contentful.entry.*`, `contentful.mapping.*`, `contentful.renderer.*` | Local SFNext terminal or MRT logs.                                     |
| Image/video loading             | `contentful.asset.*`                                                                        | Local SFNext terminal or MRT logs; browser Network for asset delivery. |
| Overlay installation            | `contentful.install.*`                                                                      | Installer terminal output.                                             |

Narrow searches by time, site, entry ID or renderer. App diagnostics omit secrets
and content values, but platform/provider logs can contain more information.
Review logs before sharing them.

### B2C authoring and health logs

Look for `custom-contentful-*.log` in Business Manager under **Administration →
Site Development → Development Setup → Log Files**, or search `contentful.` in
Log Center. Configure the `contentful` category under **Administration →
Operations → Custom Log Settings**. Enable INFO/DEBUG temporarily for more detail.

For governed requests, inspect **Administration → Operations → Service Status**
and the `contentful.cda.api` or `contentful.management.api` service configuration.
Communication logging is off by default. Avoid enabling payload logging as a
routine troubleshooting step: response bodies may contain content or credentials.

### SFNext / Managed Runtime logs

Tail MRT logs during reproduction, or use Log Center for history. In Log Center,
select service type `mrt`, request type `SSR` and the target project's host.
The MRT Log Center integration must be enabled for the environment.

For more detail, temporarily set `MRT_LOG_LEVEL` (or `SFCC_LOG_LEVEL`) to `debug`
and check **Runtime Admin → Environment Settings → Advanced → Log Filtering**.
Restore the desired level afterward. See Salesforce's
[MRT debugging guide](https://developer.salesforce.com/docs/commerce/b2c-commerce/guide/debugging.html).

### CLI log workflows

With a [configured sandbox](sandbox-development.md#select-a-sandbox), run:

```sh
npm exec -- task logs:ecom -- --instance dev --since 10m --count 100
npm exec -- task logs:ecom:tail -- --instance dev
```

For service-framework logs:

```sh
npm exec -- b2c logs get --instance dev --filter service-main --search contentful.cda.api --since 10m
```

For the live storefront stream:

```sh
npm exec -- task logs:mrt -- --project YOUR_MRT_PROJECT --environment YOUR_MRT_ENVIRONMENT
```

These commands read logs; they do not enable logging or change remote settings.
A quiet stream may mean that the action has not run or its log level is filtered.

### Browser and cache boundaries

Picker failures appear as localized messages. Select the picker iframe in browser
DevTools and inspect `ContentfulPicker-Session` and `ContentfulPicker-Search` in
Network. A login redirect or HTML response usually indicates an expired session
or routing problem. Reopen Page Designer through Business Manager.

For a 403, check the site's full Content Picker permission. An explicit
`csrf_invalid` response identifies the app's CSRF rejection; a generic 403 alone
does not distinguish permissions from native session/CSRF checks. Do not disable
CSRF to work around a failed request. A failed saved-item lookup preserves the
selection; unavailable/unpublished content requires a new selection or clearing it.

A healthy ECOM connection does not validate MRT secrets, mapped renderers or
storefront deployment. An HTTP 200 page can still omit unavailable content.
MRT/CDN cached HTML can bypass content fetching; reproduce with an uncached request
or invalidate the affected page cache when testing changes.

### Contentful components missing only in Page Designer

Check the MRT failure's HTTP status, content locale, entry/asset ID, space and
environment. The storefront's `default` locale must resolve to the site's configured
default locale; it is not a Contentful locale code. Verify that locale is enabled
in the selected Contentful environment.
