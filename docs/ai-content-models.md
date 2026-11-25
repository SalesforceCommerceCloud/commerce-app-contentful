# Generate Contentful models from storefront components

[Mapping skill](ai-model-mappings.md) · [Included models](included-content-models.md)

Use the supplied [Generate Contentful Models skill](../package/storefront-next/.claude/skills/generate-contentful-models/SKILL.md)
when your storefront has components but your Contentful space has no suitable
models. Both skills install under `.claude/skills/` through the normal storefront
overlay. Keep both folders together.

## Generate a model proposal

Provide the storefront root, selected components or intended content, and your
editorial requirements: languages, required content, images and nested content.
With read access, the skill checks existing types for reuse, including unpublished
models through the Management API. Without access it can still produce an offline
proposal, but cannot confirm remote ID availability or target locales.

```text
Use .claude/skills/generate-contentful-models/SKILL.md.
Inspect this storefront's Hero and ContentCard components. Design compatible
Contentful models, reusing suitable types in my configured space/environment.
Generate local migration scripts and mapping proposals, and explain required fields,
localization, image references and child content. Do not apply remote changes yet.
```

The result includes a model proposal, version-controlled Contentful migration
scripts (in the storefront's existing location, otherwise `contentful/migrations/`),
and a compatible mapping fragment. Review field types, localization and references,
plus any component registration or adapter work identified by the skill.

## Create models and save mappings

To apply the models, request creation in the specific space/environment and provide
management access through an authorized connector or existing Contentful developer
tooling. A Delivery token cannot create models. No additional MRT dependency or
runtime environment variable is required.

```text
Create and activate the proposed models in space SPACE_ID, environment ENVIRONMENT_ID,
using my existing management access. Preserve existing models and entries. Verify
the resulting schemas, then validate and save the corresponding storefront mappings.
```

The skill creates and verifies the models, then validates and saves
`src/extensions/contentful/config/model-mappings.json`, preserving unrelated mappings.
Review its validation results and any remaining work. Request draft content types
explicitly if activation is not desired. Also request component exposure if a
selected view needs registration or an adapter.

When applying a generated script yourself, use your installed, authenticated
Contentful CLI with explicit target identifiers, for example:

```sh
contentful space migration --space-id SPACE_ID --environment-id ENVIRONMENT_ID contentful/migrations/001-create-promotion.cjs
```

Review the migration plan before execution. The script is an artifact for
Contentful's migration tooling; `node FILE.cjs` alone does not apply it. Consult
your installed CLI for authentication and host configuration. See
[Contentful's migration guide](https://www.contentful.com/developers/docs/tutorials/cli/scripting-migrations/).

## Verify content rendering

Activated models alone do not produce storefront content. Create and publish a
representative entry and any referenced entries/assets, confirm the saved mappings,
build/deploy the storefront, and verify rendering. The skill does not create sample
content or deploy unless you request that work. See [mapping setup](model-mappings.md)
and [debugging](debugging.md).
