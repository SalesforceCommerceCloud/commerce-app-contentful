# Generate mappings with an AI tool

[Mapping contract](model-mappings.md) · [Included examples](included-content-models.md) · [Generate missing models](ai-content-models.md)

Use the repository-owned [Generate Contentful Mappings skill](../package/storefront-next/.claude/skills/generate-contentful-mappings/SKILL.md)
to evaluate live Contentful models against the React components in your SFNext
storefront and produce mapping JSON. The complete skill ships in the CAP ZIP and is copied into your storefront by
`npm run install:storefront -- /path/to/storefront`. It lives at
`.claude/skills/generate-contentful-mappings/`. Commit this directory with the
storefront source. The skill and its helpers are development tools; no runtime
registration or placement in `public/` is needed.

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

No prebuilt component catalogue is needed. The AI scans component/region decorators,
the generated registry, prop types, implementations and loaders. It checks rendered
region slots and referenced child models rather than inferring eligibility from a
component's name alone. Keep the generated registry aligned with your source using
your storefront's normal build workflow.

The skill also reports promising components that are not registered yet, including
the matching models, compatible props and changes needed. Those candidates stay
out of saved mappings until registered. If you request exposing selected candidates,
it can add metadata/regions or a dedicated presentation adapter, regenerate the
registry, and validate and save the resulting mappings. Editable Page Designer
attributes are not required for mapping.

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
It works without the CAP repository; the validator executes the installed storefront parser
using that storefront's TypeScript dependency. Normal generation/update requests save
the configuration directly; ask for draft-only analysis when you want a proposal
without changing storefront files.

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

Use Node.js 22.13+ on the 22.x line or 24+. Discovery uses Node built-ins; mapping validation uses the storefront's installed
TypeScript parser and TypeScript dependency. This dependency is for the skill CLI;
the storefront Vite plugin needs no additional validator dependency. With credentials
already provided to the process environment,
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

The validator executes the installed storefront parser. Add `--parser RELATIVE_PATH`
if its location differs. It does not verify renderer deployment, prop type
compatibility, Contentful field existence or rendered region layouts; the skill
evaluates those from source and schema evidence. If the parser or integration is
unavailable, restore/install it before validation; install the storefront development
dependencies when TypeScript is missing. API/credential failures
must be reported, not replaced with invented live discoveries.

## Review and verify

The skill saves the merged configuration to the storefront's
`src/extensions/contentful/config/model-mappings.json` and reports model, renderer,
field and region choices, defaults, preserved mappings, gaps and validation results. Review
ambiguous matches and unresolved requirements. Plain text and Rich Text are distinct
data shapes; this CAP does not transform values to make incompatible types fit.

Review the saved JSON diff in your storefront. For draft-only output, apply the
reviewed mappings to that same configuration path when ready.
[Register the mapping Vite plugin](configuration.md#register-mapping-validation)
and rebuild and deploy, following the [mapping setup steps](model-mappings.md#configure-mappings).
The registered plugin validates structure and renderer registration on every fresh development startup and
build; restart development after edits.
The skill does not change external configuration or deploy unless explicitly
requested. Verify the result on the deployed storefront.
