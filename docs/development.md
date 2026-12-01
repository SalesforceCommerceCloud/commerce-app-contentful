# Development and Validation

[Quick start](../README.md) · [Sandbox development](sandbox-development.md)

Use this guide when building or changing the Commerce App itself. To integrate it
with a storefront, start with [configuration](commerce-app.md).

## Setup

Use Node.js **22.16+ on the 22.x release line, or 24+**:

```sh
npm ci
npm run build
```

The build creates the installable CAP in `dist/package/`; local checks need no
sandbox credentials. See [sandbox deployment](sandbox-development.md#manual-b2c-commerce-deployment)
to install it.

## Common Commands

Run these at the repository root:

| Command                                     | Purpose                                                       |
| ------------------------------------------- | ------------------------------------------------------------- |
| `npm run build`                             | Compile, assemble, and validate the CAP.                      |
| `npm run package`                           | Build and create the CAP ZIP in `dist/`.                      |
| `npm run install:storefront -- <directory>` | Copy the overlay into an existing Storefront Next repository. |
| `npm run lint`                              | Check formatting, lint rules, and ISML.                       |
| `npm run lint:fix`                          | Apply ESLint fixes.                                           |
| `npm run format`                            | Format supported source files and templates.                  |
| `npm test`                                  | Build and run the complete test suite.                        |
| `npm run test:coverage`                     | Run tests with the required 100% coverage gates.              |

For a complete local release check, share one build across tests and packaging:

```sh
npm exec -- task test:coverage test:coverage:management package
```

Use `npm exec -- task --list` to discover other checks. Run the build before using
standalone artifact validators such as `npm exec -- task validate:xml`, which
inspect existing output. Do not run separate build/test processes concurrently in
one checkout; they share output directories.

## Pull Request Validation

[PR validation](../.github/workflows/pr-validation.yml) runs on every pull request
and manual dispatch, and is reused by release publishing. The `Validate CAP` job checks dependency
download origins before `npm ci`, then runs the complete local release check above.
The Taskfile owns the build, tests, coverage gates, and packaging; CI preserves the
existing 100% non-storefront coverage requirements and third-party Lit exclusion.
No sandbox or Contentful credentials are required.

Download coverage reports, the assembled build, and the validated CAP ZIP from the workflow's Actions
artifacts. Coverage reports are uploaded after failed validation when available;
the CAP is uploaded only after the checks succeed. Consumer storefront builds and
native Business Manager verification remain separate checks.

## Release Publishing

[Release](../.github/workflows/release.yml) runs on pushes to `release`. It reuses
PR validation, including both existing 100% coverage gates, then publishes a GitHub
release tagged `v<version>` using `package/commerce-app.json`. Bump that version
before each new release. If that version already has a GitHub release, publication
is skipped successfully and existing assets remain unchanged. Validation still runs
on every push, so documentation and tooling changes do not require a version bump.
Release lookup errors fail the workflow rather than being treated as a new version.

Release assets include the installable CAP ZIP and `contentful-build.tar.gz`, which
contains the complete assembled `package/` tree. Publishing uses the exact validated
artifacts and commit, without rebuilding. Only the publishing job receives repository
write permission; no additional credentials are required.

## Storefront Next Compatibility

See the [README requirements](../README.md#requirements) for the Storefront Next template
and B2C Commerce compatibility versions. The storefront also needs
`@salesforce/storefront-next-runtime` **1.1.0 or later**. The CAP minimum uses the
customer template version, not the SDK package version.

After copying the overlay, run the target storefront's build and typecheck.
Customized storefronts and the supplied [demonstrations](contentful-demos.md)
may need adjustments to their native component imports and props.

## Verify in a Storefront and Sandbox

Local tests do not replace a consumer storefront build or native BM verification.
Before release, check the affected installation, connection, picker, rendering, and
Live Preview workflows, including site isolation.

See [sandbox development](sandbox-development.md) for cartridge uploads and debugging,
and [troubleshooting](debugging.md) for diagnostics. Contributor implementation
and test conventions live in [AGENTS.md](../AGENTS.md) which routes to the relevant scoped guides.

## UI Localization

Business Manager UI translations cover Arabic (Morocco), German, English, Spanish,
French, Italian, Japanese, Korean, Dutch, Polish, Portuguese, Simplified Chinese,
and Traditional Chinese. English is the fallback. The merchant's Business Manager
interface locale selects these strings independently of the storefront or Contentful
content locale. Business Manager resource lookups can follow its data-editing locale;
the app therefore selects the UI-region bundle, then the UI-language bundle, then
an explicit English bundle. The `_en.properties` anchors must match the unsuffixed
English bundles. Customer cartridges overriding English UI copy must also override
the explicit `_en` bundle. The adapter does not change the request or data-editing locale.

Maintain the matching locale-suffixed `contentfulManagement`, `contentfulPicker`,
and `contentfulHealth` resource bundles when changing screen labels, help, validation,
connection messages, or picker text. Page Designer authoring labels use the matching
bundles under `templates/resources/experience/`, including labels for the demo
components generated by the storefront build. Cartridge locale suffixes use
underscores, such as `_ar_MA` and `_zh_CN`. Keep native navigation and preference
labels aligned in `bm_extensions.xml` and installation metadata using hyphenated
`xml:lang` values, such as `ar-MA` and `zh-CN`, as required by the XML schemas.
Keep the unsuffixed bundles and `x-default` XML labels as English fallbacks.

Preserve message keys, numbered placeholders, technical identifiers, API hosts, and
environment variable names. Picker count messages support CLDR plural categories;
Arabic and Polish include their additional forms. Browser placeholders use literal
numbered substitution. The two server-formatted messages, `validation.integer` and
`connection.http`, use Java MessageFormat and require doubled literal apostrophes.
Do not apply that escaping to ordinary browser messages.

The storefront's error screens use the `extContentful` translation namespace under
`src/extensions/contentful/locales/`. The overlay supplies the 17 locales in the
current public Storefront Next template, plus the matching Business Manager language
IDs. The consumer's locale aggregation/build loads these files; adding a translation
does not enable a new site locale. Customer-owned Contentful content, demo content
seeded from the consumer's storefront translations, and ordinary storefront components
retain their own translation workflows.

Native enum values such as `metadata`, `none`, and `auto`, technical API names, and
custom-editor definition names remain identifiers or literal metadata. Runtime picker
text and modal titles are translated; definition names are not cartridge resource-key
expressions. Native Apply/Cancel controls and credential-editor forms belong to
Business Manager's translations. Developer diagnostic response bodies remain stable;
the storefront error boundaries display translated, generic messages instead.

Run the normal build/tests and the registry's `validate-translations.sh` against the
assembled CAP. Repository tests check resource keys, placeholders, nonempty text,
XML language coverage, storefront locale contracts, and cartridge packaging. These
checks do not establish translation quality or native locale resolution. Review changes
with independent back-translations, then check actual Business Manager screens and
storefronts for long labels, right-to-left layout, native label terminology, plural
counts, and fallback behavior. Translated text in an installed CAP requires an app
upgrade; it is not delivered independently of the package.
