# Demo Pages and Components

[Overview](../README.md) · [Overlay](storefront-next.md) · [Live Preview](live-preview.md)

The demos render the standard Storefront Next Home and About Us pages with
Contentful models and entries. They add separate routes without replacing the
existing storefront pages. The homepage combines editorial content with live
Commerce product and category data.

| Demo                             | Route                  | Provisioning Command    |
| -------------------------------- | ---------------------- | ----------------------- |
| [About Us](examples/about-us.md) | `/contentful-about-us` | `install:demo:about-us` |
| [Homepage](examples/homepage.md) | `/contentful-home`     | `install:demo:home`     |

## Installation

The [Storefront Next overlay](storefront-next.md) includes the routes and components that the demos require. Use the interactive scripts in this repository to create the matching Contentful models, entries, and assets in the associated environment. The scripts use the target storefront's `public/images/` and
`src/locales/LOCALE/translations.json` to generate the entries.

> [!NOTE]
> Use a non-production Contentful environment when you create the demo models and entries.

### Contentful Models

You need a Contentful Management token, such as a Personal Access Token, with permission to create and publish resources in the connected environment. Pass the token to the scripts in the `CONTENTFUL_CMA_TOKEN` environment variable.

Run the commands you need from this repository:

```sh
CONTENTFUL_CMA_TOKEN=MyContentfulPersonalToken npm run install:demo:about-us -- --storefront /path/to/storefront --apply
# Or:
CONTENTFUL_CMA_TOKEN=MyContentfulPersonalToken npm run install:demo:home -- --storefront /path/to/storefront --apply
```

Select the same **Space** and **Environment** configured in Business Manager for the site. For **Locale**, select the Contentful environment's default locale and make sure the target storefront has a matching `src/locales/LOCALE/translations.json` file.

> [!NOTE]
> For noninteractive runs, supply `--space-id`, `--environment-id`, and `--locale`.

> [!NOTE]
> For EU residency, add `--host api.eu.contentful.com --upload-host upload.eu.contentful.com`. Custom Management and upload hosts are also supported.

## Troubleshooting

### Inspect the Installation Plan

Omit `--apply` to generate a plan without API calls:

```sh
npm run install:demo:home -- --storefront /path/to/storefront --locale en-US --output /tmp/home-plan.json
```

The command doesn't overwrite an existing output file. `--apply` provisions from the current storefront
source, not from a saved plan.

### Rerunning and Failures

Rerun the script with the same target, locale, and source to resume after an interruption.
The script reuses matching published resources and resumes compatible drafts. Conflicting
schemas, changed content, or unpublished edits stop provisioning without a rollback.
The tools don't create environments, change Business Manager settings, or deploy to Managed Runtime.

## Usage

See the [About Us](examples/about-us.md) and [Homepage](examples/homepage.md)
examples for models, editable content, and verification steps. Publish changes and
all referenced content, then check the deployed page. Missing root content returns
a 503 error. Unavailable child references can be omitted. Demo responses are uncached and
excluded from indexing. For drafts and inspector coverage, see
[demonstration previews](live-preview.md#demonstration-previews).
