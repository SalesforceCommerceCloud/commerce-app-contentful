# Generate Mappings with an AI Tool

[Mapping Tools](model-mapping-tools.md) · [Mapping Reference](model-mappings.md) · [Generate Models](ai-content-models.md)

The [mapping skill](../package/storefront-next/.claude/skills/generate-contentful-mappings/SKILL.md)
compares Contentful models with storefront components and saves compatible mappings.
It is installed with the [overlay](storefront-next.md#installation).

## Configuration

Give your coding assistant:

- The storefront path and complete skill folder.
- The Contentful space and environment (default `master`), target models, and US or EU region.
- Read access through a connector or credentials in the execution environment:
  a CDA token for delivery models or a CMA token for authoring definitions.
- Existing mappings, reference depth, and whether the local storefront is deployed.

Keep the generated component registry current. If no suitable models exist,
use the [model-generation skill](ai-content-models.md) first.

## Usage

```text
Use /path/to/storefront/.claude/skills/generate-contentful-mappings/SKILL.md.
My storefront is /path/to/storefront. Query my Contentful space/environment using the
credentials already available in your execution environment. Discover the available
models and registered components, validate compatible mappings and save them to
src/extensions/contentful/config/model-mappings.json. Preserve unrelated existing
mappings and local edits. Report ambiguous matches, unsupported models, and validation
results.
```

Normal requests save mappings directly. Ask for draft-only analysis to review a
proposal first. Review the diff and unresolved matches, then build and deploy and
verify rendering. Skills don't deploy or change external configuration unless requested.

### Discover and Expose Additional Components

The skill also identifies unregistered candidates. To register suitable components,
include that scope explicitly:

```text
Use the mapping skill to find registered and unregistered components that fit my
Contentful models. Expose suitable direct-prop components using the storefront's
metadata conventions, regenerate the registry, and validate and save the mappings.
Preserve existing callers and loaders. Report ambiguous choices or adapter work
needed before proceeding with those candidates.
```

Components that need independent loaders or lack context require a presentation
adapter. See the [component exposure workflow](../package/storefront-next/.claude/skills/generate-contentful-mappings/references/component-exposure.md).

### Live Discovery and Validation Helpers

Use Node.js 22.13 or later on the 22.x line, or 24 or later, with storefront development dependencies,
including TypeScript. From the copied skill directory:

```sh
node scripts/query-models.cjs --output /path/to/output/models.json
node scripts/validate-mappings.cjs /path/to/output/contentful-mappings.json --storefront-root /path/to/storefront
```

Discovery reads `CONTENTFUL_SPACE_ID`, `CONTENTFUL_ENVIRONMENT`, and
`CONTENTFUL_CDA_TOKEN`. Use `--api cma` with `CONTENTFUL_CMA_TOKEN` for authoring,
`--region eu` for EU residency, or `--host HOSTNAME` for a custom endpoint. The tool doesn't
overwrite inventory output. These options don't change CAP runtime settings.

The validator uses the installed storefront parser (`--parser RELATIVE_PATH` can
override its location). It checks structure, not Contentful schemas, prop
compatibility, or deployment. See [live discovery details](../package/storefront-next/.claude/skills/generate-contentful-mappings/references/live-discovery.md).
