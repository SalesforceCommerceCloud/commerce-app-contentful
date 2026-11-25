# Generate mappings with an AI tool

[Mapping contract](model-mappings.md) · [Included examples](included-content-models.md) · [Generate missing models](ai-content-models.md)

Use the supplied [Generate Contentful Mappings skill](../package/storefront-next/.claude/skills/generate-contentful-mappings/SKILL.md)
to evaluate live Contentful models against the React components in your SFNext
storefront and produce mapping JSON. Install it with `npm run install:storefront -- /path/to/storefront` and commit the
complete `.claude/skills/generate-contentful-mappings/` folder with your storefront.
It is a development tool; no runtime registration is needed.

If no suitable model exists, use the companion
[model-generation skill](ai-content-models.md) to derive models from your components.
It can generate local creation artifacts or apply models when requested, then
return to this skill for mapping validation and persistence.

## Provide the inputs

Give your AI tool:

- The SFNext storefront repository path and the complete skill folder. The CAP
  checkout is not required after copying or installing the skill.
- The Contentful space/environment and models you want mapped; environment defaults
  to `master`.
- Read access through an available Contentful connector or credentials in the
  execution environment. Use a CDA token for delivery models, or a CMA token for
  unpublished/authoring definitions. Identify US/EU data residency.
- Existing storefront mapping JSON when updating configuration, and the configured
  reference depth. The file is the complete mapping configuration.
- Whether the local storefront revision is deployed; local source and registry
  discovery cannot establish deployment status.

No component catalogue is needed. Keep your generated registry current using the
storefront's normal build workflow. The skill checks component props, loaders and
regions, and reports compatible components that need registration or an adapter.
It saves only mappings for verified, registered renderers. See
[component exposure](#discover-and-expose-additional-components) to request that work.

## Invoke the skill

For a tool that accepts instruction files, provide the `SKILL.md` path directly:

```text
Use /path/to/storefront/.claude/skills/generate-contentful-mappings/SKILL.md.
My storefront is /path/to/storefront. Query my Contentful space/environment using the
credentials already available in your execution environment. Discover the available
models and registered components, validate compatible mappings and save them to
src/extensions/contentful/config/model-mappings.json. Preserve unrelated existing
mappings and local edits. Report ambiguous matches, unsupported models and validation
results.
```

Claude Code uses the storefront's `.claude/skills/` directory. Other tools can
read `SKILL.md` directly or install the complete folder using their supported
mechanism. Keep its `scripts/`, `references/` and `agents/` resources together.
Normal generation/update requests save the configuration directly; ask for
draft-only analysis when you want a proposal without changing storefront files.

## Discover and expose additional components

Normal discovery includes unregistered candidates without changing component source.
To also implement exposure, include that scope in your request, for example:

```text
Use the mapping skill to find registered and unregistered components that fit my
Contentful models. Expose suitable direct-prop components using the storefront's
metadata conventions, regenerate the registry, and validate and save the mappings.
Preserve existing callers and loaders. Report ambiguous choices or adapter work
needed before proceeding with those candidates.
```

The skill confirms generated renderer IDs before saving mappings. Adding metadata
can make a component available to Page Designer authors. Components that require
independent loaders or unavailable context need an appropriate presentation adapter;
metadata alone cannot make them compatible. See the skill's
[component exposure workflow](../package/storefront-next/.claude/skills/generate-contentful-mappings/references/component-exposure.md).

## Live discovery and validation helpers

Use Node.js 22.13+ on the 22.x line or 24+, and install the storefront development
dependencies, including TypeScript. With credentials in the process environment,
run from the copied skill directory:

```sh
node scripts/query-models.cjs --output /path/to/output/models.json
node scripts/validate-mappings.cjs /path/to/output/contentful-mappings.json --storefront-root /path/to/storefront
```

Model discovery reads `CONTENTFUL_SPACE_ID`, `CONTENTFUL_ENVIRONMENT` and
`CONTENTFUL_CDA_TOKEN`. For authoring models, add `--api cma` and provide
`CONTENTFUL_CMA_TOKEN`; for EU residency add `--region eu`, or select a custom
endpoint with `--host HOSTNAME`. These discovery options
do not change the CAP runtime configuration. Never include tokens in command
arguments, generated mappings or reports. The helper does not overwrite an existing
inventory file. See [live discovery details](../package/storefront-next/.claude/skills/generate-contentful-mappings/references/live-discovery.md).

The validator checks structure against the installed storefront parser; add
`--parser RELATIVE_PATH` if its location differs. It does not verify component
compatibility, Contentful fields, rendered regions or deployment. Review the skill
report for those checks and any access or validation failures.

## Review and verify

Review the saved `src/extensions/contentful/config/model-mappings.json` diff and
the skill report for mapping choices, preserved configuration, unresolved matches
and validation results. Plain text and Rich Text require compatible components;
the CAP does not transform their data shapes.

For draft-only output, apply the
reviewed mappings to that same configuration path when ready.
[Register the mapping Vite plugin](configuration.md#register-mapping-validation)
and rebuild and deploy, following the [mapping setup steps](model-mappings.md#configure-mappings).
The registered plugin validates structure and renderer registration on every fresh development startup and
build; restart development after edits.
The skill does not change external configuration or deploy unless explicitly
requested. Verify the result on the deployed storefront.
