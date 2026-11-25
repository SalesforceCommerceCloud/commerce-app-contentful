# CAP installation data

Applies to `package/impex/`. Paths below are relative to that directory unless noted.

`install/meta/system-objecttype-extensions.xml` defines BM configuration preferences
and their defaults. Its source comment records why install IMPEX must not assign
Contentful preference values; preserve saved merchant configuration on reinstall.
`install/services.xml`
defines `contentful.cda.api` and its profile, plus the fully redacted
`contentful.management.api` used by Guided Setup. The latter reuses the governed
profile and receives only per-request temporary credentials; installation data
provisions `contentful.SITEID.delivery` and `.preview` credential records, without
passwords or default credential bindings. Runtime selection derives IDs from the
trusted native site and uses `setCredentialID` for each call. Both services set
their URL and Bearer authentication per request, with framework authentication
explicitly disabled. `uninstall/services.xml`
contains service cleanup.

Delivery and Preview tokens live only in the site-specific service credential
passwords. Native CAP uninstall runs only for the final site, so earlier sites’
credential pairs require manual cleanup; see `docs/configuration.md#credentials-and-multiple-sites`.
The preview access secret is MRT-only: merchants set `CONTENTFUL_PREVIEW_SECRET`
directly in MRT. The CAP has no preference, input, parser or export for that value.
The Live Preview section provides instructions alongside the non-secret options.

`contentfulPreviewInspector` is a non-secret boolean defaulting false;
`contentfulPreviewEditorOrigin` is an optional non-secret HTTPS origin. Both are
site-specific, synchronized to MRT, and control the supplied Storefront Next preview route.

- Keep connection preference IDs aligned with ECOM services and configuration tasks.
  MRT reads non-secret space/environment/hosts and reference-depth/retry/timeout
  preferences server-side. Only its three secrets come from environment variables.
  Mappings belong to storefront JSON, not preference metadata.
  Token values must not appear in site preferences or installation data.
- Keep schema-valid service configuration and default communication logging off.
- The on-demand health hook checks the connection; no scheduled validation job
  is installed.
- Installation and cleanup must respect multiple sites sharing cartridge files.
  Test install/uninstall/reinstall and site isolation in a sandbox when changing
  packaging. CAP/schema validation alone does not execute these lifecycle flows.
- Run `npm exec -- task validate:xml` for the official CLI XSDs and static references.
  Register the appropriate schema when introducing a new XML document type.
  Run `npm run format` for supported XML formatting.
- Read `package/commerce-app.json`, cartridge layout/package files and README together
  when changing domain/path registration. Preserve automatic site versus BM cartridge
  assignment rather than telling merchants to create a `Sites-Site` site.

Read the pinned `b2c-metadata` skill through `.ai/b2c-tooling.md` for platform XML
behavior. Keep `npm exec -- task validate:xml` as the repository validation command.

`package/app-configuration/tasksList.json` is the installed app's setup checklist.
Keep its four steps aligned with Guided Setup, storefront integration, optional
Live Preview, and optional Page Designer verification, in that order. Guided Setup
instructions include the service credential and MRT environment variable handoff;
there is no separate MRT task. Preserve the authored task keys, keep numbering
contiguous, and use registered/native BM destinations. Image
verification needs the built-in component and picker permission, not entry models
or renderer mappings.

Keep `translations/en-US.json` identical to the canonical task names and descriptions.
Other shipped locale files contain translated values with the same task keys.
Preserve product/component names and English interface names that users must locate,
such as Guided Setup and Contentful Image. When task wording changes, update every
locale and review each translation through a back-translation to English; do not
replace localized values with English fallbacks. Tests check English coherence,
locale key coverage and packaged copies, not linguistic quality.
