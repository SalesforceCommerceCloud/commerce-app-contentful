# Consumer documentation

Root `README.md` is the concise checkout quick start. `package/README.md` describes
an extracted, already-built CAP. Detailed guides live here. Checkout installation
uses assembled `dist/package/`, never the repository root or incomplete `package/`.
Keep commands aligned with `package.json` and `Taskfile.yml`.

Lead setup with Guided Setup: connect using a PAT/region, select and validate,
save, explicitly export/deploy MRT secrets, configure mappings and verify. Manual
Connected Environment remains an alternative. BM saves do not deploy MRT secrets.
Only `CONTENTFUL_CDA_TOKEN` is required; optional preview adds
`CONTENTFUL_PREVIEW_TOKEN` and `CONTENTFUL_PREVIEW_SECRET`. Non-secret settings
come from synchronized site preferences. CAP health uses Delivery; BM Status also
checks configured Preview credentials.

Document the current CAP only; omit prior-version migration and compatibility
instructions. Contentful's model-creation migration DSL is a current authoring
tool, not a CAP upgrade path. Keep consumer instructions task-oriented and link
shared setup instead of duplicating it. Narrow implementation explanations belong
in source comments; durable agent constraints belong under `.ai/`.

Preserve executable examples and their tests, especially starter mapping JSON and
complete direct-embedding route examples. Update relative links and navigation
when moving content. A local test/build does not establish consumer SFNext build,
sandbox installation, browser behavior or live Contentful connectivity.
