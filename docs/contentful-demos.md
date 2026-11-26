# Demo Pages and Components

[Overview](../README.md) · [Overlay](storefront-next.md) · [Live Preview](live-preview.md)

The demos render the standard Storefront Next Home and About Us pages using
Contentful models and entries. They add separate routes without replacing the
ordinary storefront pages. The homepage combines editorial content with live
Commerce product and category data.

| Demo                             | Route                  | Provisioning Command    |
| -------------------------------- | ---------------------- | ----------------------- |
| [About Us](examples/about-us.md) | `/contentful-about-us` | `install:demo:about-us` |
| [Homepage](examples/homepage.md) | `/contentful-home`     | `install:demo:home`     |

## Installation

The [Storefront Next overlay](storefront-next.md) includes the routes and components required for the demos. The matching Contentful models, entries, and assets must be created in the associated environment using the interactive scripts provided by this repository. The scripts use the target storefront's `public/images/` and
`src/locales/LOCALE/translations.json` to generate the entries.

> [!NOTE]
> The use of a non-production Contentful environment is recommended when creating the demo models and entries.

### Contentful Models

A Contentful Management token (such as a Personal Access Token) with permission to create and publish resources in the connected environment is required. Pass this value to the scripts via the `CONTENTFUL_CMA_TOKEN` environment variable.

Run the desired commands from this repository:

```sh
CONTENTFUL_CMA_TOKEN=MyContentfulPersonalToken npm run install:demo:about-us -- --storefront /path/to/storefront --apply
# Or:
CONTENTFUL_CMA_TOKEN=MyContentfulPersonalToken npm run install:demo:home -- --storefront /path/to/storefront --apply
```

Select the same **Space** and **Environment** configured in Business Manager for the site. For **Locale**, select the Contentful environment's default locale and ensure the target storefront has a matching `src/locales/LOCALE/translations.json` file.

> [!NOTE]
> For noninteractive runs, supply `--space-id`, `--environment-id`, and `--locale`.

> [!NOTE]
> For EU residency, add `--host api.eu.contentful.com --upload-host upload.eu.contentful.com`; custom Management/upload hosts are also supported.

## Troubleshooting

### Inspect the Installation Plan

Omit `--apply` to generate a plan without API calls:

```sh
npm run install:demo:home -- --storefront /path/to/storefront --locale en-US --output /tmp/home-plan.json
```

An existing output file is not overwritten. `--apply` provisions from the current storefront
source, not from a saved plan.

### Re-Running and Failures

Rerun with the same target, locale, and source to resume after interruption.
Matching published resources are reused; compatible drafts can resume. Conflicting
schemas, changed content, or unpublished edits stop provisioning without rollback.
The tools do not create environments, change BM settings, or deploy MRT.

## Usage

See the [About Us](examples/about-us.md) and [homepage](examples/homepage.md)
examples for models, editable content, and verification steps. Publish changes and
all referenced content, then check the deployed page. Missing root content returns
503; unavailable child references can be omitted. Demo responses are uncached and
excluded from indexing. For drafts and inspector coverage, see
[demonstration previews](live-preview.md#demonstration-previews).
