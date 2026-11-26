# Platform Reference Lookup

Use the repository-pinned CLI, not an unrelated globally installed release:

```sh
npm exec -- b2c docs skill --all --search "TOPIC"
npm exec -- b2c docs skill --collection COLLECTION SKILL_NAME
```

For syntax, use the pinned command's `--help`. Public references and general skills
may target a different release or classic storefront patterns; installed consumer
contracts remain authoritative. Do not replace this app's BM pipelet adapters or
plain-object editor values merely to match a generic example.

Sandbox operation instructions belong in [sandbox development](../docs/sandbox-development.md).
Documentation lookup must not start upload watchers, attach debuggers, or modify
remote configuration. CLI installation does not imply an MCP server is configured.
