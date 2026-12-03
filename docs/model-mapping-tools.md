# Model Mapping Tools and AI Skills

[Overview](../README.md) · [Overlay](storefront-next.md) · [Mapping Reference](model-mappings.md)

The mapping tools help developers connect Contentful models with storefront React
components. Use the mapping skill with existing models, or the model-generation
skill when your components need new Contentful models. You can also edit mappings
manually. AI tooling isn't required to render content.

## Installation

Both skills are included in the [Storefront Next overlay](storefront-next.md#installation)
under `.claude/skills/`. Commit both complete folders with the storefront. Claude
Code discovers them there; other coding assistants can read `SKILL.md` directly.

## Configuration

Provide the storefront path, Contentful space and environment, selected models or
components, and read access for discovery. Creating models requires management
access and an explicitly requested remote target. Keep credentials in the
execution environment. Never put them in prompts, mappings, or source control.

## Usage

- [Generate mappings](ai-model-mappings.md) from existing models and components.
- [Generate models](ai-content-models.md) from components and editorial requirements.
- [Configure mappings manually](model-mappings.md) or [write a renderer](examples/component-authoring.md).

Review generated changes, build and deploy, then verify published content in the
storefront. Structural validation alone doesn't establish component compatibility.
