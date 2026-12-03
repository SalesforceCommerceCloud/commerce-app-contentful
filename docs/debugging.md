# Troubleshooting and Logs

[Quick start](../README.md) · [Contentful Integration Commerce App](commerce-app.md)

## Start Here

| Symptom                          | First checks                                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Unknown `contentful.entryPicker` | Active code version, Business Manager (BM) cartridge path, and both cartridges installed.                                                    |
| Picker cannot load content       | Site-specific Content Picker permission, connection settings, and saved service credentials. Reopen Page Designer if the BM session expired. |
| Picker is empty                  | Content must be published in the configured space or environment. Picker search does not depend on storefront mappings.                      |
| Selected content does not render | Managed Runtime (MRT) environment variables, deployed model mappings, registered renderer, and a page or route that renders the component.   |
| Connection setting has no effect | Selected BM site, saved Configuration, and preference synchronization. Verify MRT secrets separately.                                        |
| Images or video are blocked      | Registered media CSP contributor and the document's `img-src` / `media-src` policy.                                                          |
| Changes are not visible          | Rebuild or deploy mapping changes. Check Contentful publication, preference synchronization, and MRT or CDN page caching.                    |

See [Business Manager](commerce-app.md) for permissions and
[Live Preview troubleshooting](live-preview.md#troubleshooting) for preview access,
framing and refresh problems.

## Diagnostic Reference

Use logs from the runtime where the failure occurs:

| Area                            | Search filters                                                                              | Where                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| BM pickers and API calls        | `contentful.picker.*`, `contentful.service.*`                                               | B2C custom application logs or Log Center.                                                    |
| Connection health               | `contentful.health.*`                                                                       | B2C logs and the app's connection-health result.                                              |
| Guided Setup                    | `contentful.setup.*`, service `contentful.management.api`                                   | B2C logs and Service Status.                                                                  |
| Storefront loading and mappings | `contentful.fetch.*`, `contentful.entry.*`, `contentful.mapping.*`, `contentful.renderer.*` | Local Storefront Next terminal or MRT logs.                                                   |
| Image or video loading          | `contentful.asset.*`                                                                        | Local Storefront Next terminal or MRT logs. Use the browser Network panel for asset delivery. |
| Overlay installation            | `contentful.install.*`                                                                      | Installer terminal output.                                                                    |

Narrow searches by time, site, entry ID, or renderer. App diagnostics omit secrets
and content values, but platform or provider logs can contain more information.
Review logs before sharing them.

### B2C Authoring and Health Logs

Look for `custom-contentful-*.log` in Business Manager under **Administration >
Site Development > Development Setup > Log Files**, or search `contentful.` in
Log Center. Configure the `contentful` category under **Administration >
Operations > Custom Log Settings**. Enable INFO or DEBUG temporarily for more detail.

For governed requests, inspect **Administration > Operations > Service Status**
and the `contentful.cda.api` or `contentful.management.api` service configuration.
Communication logging is off by default. Avoid enabling payload logging as a
routine troubleshooting step. Response bodies may contain content or credentials.

### Storefront Next and Managed Runtime Logs

Tail MRT logs during reproduction, or use Log Center for history. In Log Center,
select service type `mrt`, request type `SSR`, and the target project's host.
The MRT Log Center integration must be enabled for the environment.

For local development, set `SFCC_LOG_LEVEL` to `debug`. On MRT, configure
**Runtime Admin > Environment Settings > Advanced > Log Level**. Restore the
desired level afterward. See Salesforce's
[Storefront Next logging guide](https://developer.salesforce.com/docs/commerce/pwa-kit-managed-runtime/guide/sfnext-logging.html).

### CLI Log Workflows

With a [configured sandbox](sandbox-development.md#select-a-sandbox), run:

```sh
npm exec -- task logs:b2c -- --instance dev --since 10m --count 100
npm exec -- task logs:b2c:tail -- --instance dev
```

For service-framework logs:

```sh
npm exec -- b2c logs get --instance dev --filter service-main --search contentful.cda.api --since 10m
```

For the live storefront stream:

```sh
npm exec -- task logs:mrt -- --project YOUR_MRT_PROJECT --environment YOUR_MRT_ENVIRONMENT
```

These commands read logs. They don't enable logging or change remote settings.
A quiet stream may mean that the action hasn't run or its log level is filtered.

### Browser and Cache Boundaries

Use the picker iframe's Network panel to inspect `ContentfulPicker-Session` and
`ContentfulPicker-Search`. Login redirects or HTML responses suggest a session
problem. Reopen Page Designer. For 403 responses, check the site's full Content
Picker permission. `csrf_invalid` identifies the app's cross-site request forgery (CSRF) rejection. Don't
disable CSRF to work around it.

A healthy BM connection does not validate MRT credentials or mappings. Cached
HTML can bypass fetching. Use an uncached request when testing published changes.
Unavailable content may render nothing even when the page returns HTTP 200.

### Contentful Components Missing Only in Page Designer

Check the MRT response, locale, content ID, and space or environment. Page Designer's
`default` locale must resolve to the site's actual default locale, which must be
enabled in Contentful.
