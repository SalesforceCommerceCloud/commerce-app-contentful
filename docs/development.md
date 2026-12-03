# Development and Validation

[Quick start](../README.md) · [Sandbox development](sandbox-development.md)

Use this guide when building or changing the Contentful Integration Commerce App itself. To integrate it
with a storefront, start with [configuration](commerce-app.md).

## Setup

Use Node.js **22.22.2+ on the 22.x release line, 24.15+ on the 24.x release line, or 26+**:

```sh
npm ci
npm run build
```

The build creates the installable Commerce App Package (CAP) in `dist/package/`. Local checks need no sandbox credentials. See [sandbox deployment](sandbox-development.md#manual-b2c-commerce-deployment)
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
npm exec -- task test:coverage package
```

Use `npm exec -- task --list` to discover other checks. Run the build before using
standalone artifact validators such as `npm exec -- task validate:xml`, which
inspect existing output. Don't run separate build or test processes concurrently in
one checkout because they share output directories.

## Pull Request Validation

All pull requests (PRs) run a full suite of build and validation checks that enforce 100% test coverage for non-storefront code. You must also manually verify the behavior of the compiled app.

Open a PR's **Checks** tab for validation results and failure annotations. Open the
linked Actions run for test and coverage summaries; download its `coverage` artifact
for the browsable HTML coverage report and JUnit results.

CodeQL findings appear under **Security > Code scanning** and in the associated
PR checks.

Storefront compatibility results appear in the **Storefront compatibility** check.
Its Actions summary identifies the template release and commit tested. Download
`storefront-compatibility` for build logs and storefront test reports.

## Release Publishing

After validation succeeds on a push to `release` with an unreleased version in `package/commerce-app.json`, the workflow automatically publishes the release. You can then submit the ZIP file to the [Commerce Apps](https://github.com/SalesforceCommerceCloud/commerce-apps)
repository as a new version.

## Storefront Next Compatibility

See the [README requirements](../README.md#requirements) for the Storefront Next template
and B2C Commerce compatibility versions. The storefront also needs
`@salesforce/storefront-next-runtime` **1.1.0 or later**. The CAP minimum uses the
customer template version, not the SDK package version.

After copying the overlay, run the target storefront's build and typecheck.
Customized storefronts and the supplied [demonstrations](contentful-demos.md)
may need adjustments to their native component imports and props.

## Verify in a Storefront and Sandbox

Local tests don't replace a consumer storefront build or native Business Manager verification.
Before release, check the affected installation, connection, picker, rendering, and
Live Preview workflows, including site isolation.

See [sandbox development](sandbox-development.md) for cartridge uploads and debugging,
and [troubleshooting](debugging.md) for diagnostics. Contributor implementation
and test conventions live in [AGENTS.md](../AGENTS.md), which routes to the relevant scoped guides.

## UI Localization

Business Manager UI translations cover Arabic (Morocco), German, English, Spanish,
French, Italian, Japanese, Korean, Dutch, Polish, Portuguese, Simplified Chinese,
and Traditional Chinese. English is the fallback. The merchant's Business Manager
interface locale selects these strings independently of the storefront or Contentful
content locale. Business Manager resource lookups can follow its data-editing locale. The app therefore selects the UI-region bundle, then the UI-language bundle, then
an explicit English bundle. The `_en.properties` anchors must match the unsuffixed
English bundles. Customer cartridges overriding English UI copy must also override
the explicit `_en` bundle. The adapter doesn't change the request or data-editing locale.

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
environment variable names. Picker count messages support CLDR plural categories. Arabic and Polish include their additional forms. Browser placeholders use literal
numbered substitution. The two server-formatted messages, `validation.integer` and
`connection.http`, use Java MessageFormat and require doubled literal apostrophes.
Don't apply that escaping to ordinary browser messages.

The storefront's error screens use the `extContentful` translation namespace under
`src/extensions/contentful/locales/`. The overlay supplies the 17 locales in the
current public Storefront Next template, plus the matching Business Manager language
IDs. The consumer's locale aggregation or build loads these files. Adding a translation doesn't enable a new site locale. Customer-owned Contentful content, demo content
seeded from the consumer's storefront translations, and ordinary storefront components
retain their own translation workflows.

Native enum values such as `metadata`, `none`, and `auto`, technical API names, and
custom-editor definition names remain identifiers or literal metadata. Runtime picker
text and modal titles are translated. Definition names aren't cartridge resource-key
expressions. Native **Apply** and **Cancel** controls and credential-editor forms belong to
Business Manager's translations. Developer diagnostic response bodies remain stable. The storefront error boundaries display translated, generic messages instead.

Run the normal build and tests, and the registry's `validate-translations.sh` against the
assembled CAP. Repository tests check resource keys, placeholders, nonempty text,
XML language coverage, storefront locale contracts, and cartridge packaging. These checks don't establish translation quality or native locale resolution. Review changes
with independent back-translations, then check actual Business Manager screens and
storefronts for long labels, right-to-left layout, native label terminology, plural
counts, and fallback behavior. Translated text in an installed CAP requires an app upgrade. It isn't delivered independently of the package.
