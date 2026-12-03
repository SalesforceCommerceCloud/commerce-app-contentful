# Generate Contentful Models from Storefront Components

[Mapping Tools](model-mapping-tools.md) · [Generate Mappings](ai-model-mappings.md)

The [model-generation skill](../package/storefront-next/.claude/skills/generate-contentful-models/SKILL.md)
designs Contentful models from storefront components and editorial requirements.
It can create local migration scripts or apply models to an authorized remote target.

## Configuration

Install the [overlay skills](model-mapping-tools.md#installation). Provide the
storefront root, selected components, and requirements for languages, images,
required fields, and linked content. Read access lets the skill check existing
models. Offline proposals can't confirm remote IDs or locales.

## Usage

### Generate a Model Proposal

```text
Use .claude/skills/generate-contentful-models/SKILL.md.
Inspect this storefront's Hero and ContentCard components. Design compatible
Contentful models, reusing suitable types in my configured space/environment.
Generate local migration scripts and mapping proposals, and explain required fields,
localization, image references, and child content. Do not apply remote changes yet.
```

Review the proposed fields, localization, references, and mapping fragment.
Migration scripts use the storefront's existing location. Otherwise, they use `contentful/migrations/`.

### Create Models and Save Mappings

Provide management access and explicitly identify the remote target:

```text
Create and activate the proposed models in space SPACE_ID, environment ENVIRONMENT_ID,
using my existing management access. Preserve existing models and entries. Verify
the resulting schemas, then validate and save the corresponding storefront mappings.
```

Creation activates models unless you request drafts. Mapping updates preserve
unrelated configuration. Request component registration or adapter work if needed.

To apply a generated script yourself, use an authenticated Contentful CLI:

```sh
contentful space migration --space-id SPACE_ID --environment-id ENVIRONMENT_ID contentful/migrations/001-create-promotion.cjs
```

Review the migration plan before you run it. Running the file with Node alone doesn't
apply it. See [Contentful migration tooling](https://www.contentful.com/developers/docs/tutorials/cli/scripting-migrations/).
Publish representative entries and references, build and deploy, and verify rendering.
Sample content and deployment require separate requests.
