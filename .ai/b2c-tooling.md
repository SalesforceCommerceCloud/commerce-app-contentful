# B2C platform tooling and skill routing

Read this when work needs Salesforce platform behavior, cartridge/ISML guidance,
or a sandbox workflow. Consumer setup is in `docs/sandbox-development.md`; this file
contains agent routing rather than copied upstream instructions.

## Read the relevant bundled skill

The root dev dependency pins the B2C CLI and its bundled skill collections. Read
only the skill matching the work, using the CLI from this repository root:

```sh
npm exec -- b2c docs skill --collection b2c SKILL_NAME
npm exec -- b2c docs skill --collection storefront-next SKILL_NAME
```

| Work                                                        | Collection        | Skill                             |
| ----------------------------------------------------------- | ----------------- | --------------------------------- |
| BM menus, pipelines, permissions and management screens     | `b2c`             | `b2c-business-manager-extensions` |
| ISML tags, expressions, escaping and template structure     | `b2c`             | `b2c-isml`                        |
| Governed Contentful HTTP integration and service callbacks  | `b2c`             | `b2c-webservices`                 |
| Site preferences and metadata XML                           | `b2c`             | `b2c-metadata`                    |
| Safe ECOM diagnostics and logger usage                      | `b2c`             | `b2c-logging`                     |
| Storefront Next decorators, registry components and regions | `storefront-next` | `sfnext-page-designer`            |

Use `npm exec -- b2c docs skill --all --search "TOPIC"` to discover another skill,
then read its exact collection/name. Search/read platform references with
`npm exec -- b2c docs search "TOPIC"` and `npm exec -- b2c docs read --help`.
For CLI syntax, prefer the pinned command's `--help`; online documentation and an
installed editor extension can describe a different release.

Keep repository/user instructions authoritative. General skills can describe storefront
patterns that do not apply to the BM pipeline adapters or Storefront Next React overlay.
Do not replace our plain-object Page Designer boundary, private credentials,
registry eligibility rules, generated type workspace or mapping contract based on
an unrelated example. The portable Contentful skills use the installed storefront contracts; these CLI
references are repository development aids, not consumer prerequisites.

## Validate locally; connect only for the authorized task

Run `npm run build` for local formatting, lint, cartridge types, ISML, XML/reference,
CAP and Page Designer schema validation; run `npm test` separately for tests. The official B2C editor extension
adds ISML formatting/diagnostics, XML completion and Script API IntelliSense; those
editor checks do not replace the repository checks or a consumer Storefront Next build.

`dev:watch` uploads/deletes remote cartridge files; `debug:cartridges` connects a
live debugger and can pause requests. Neither belongs in local builds, startup tasks or
an unattended documentation lookup. `logs:ecom`, `logs:ecom:tail`, and `logs:mrt`
read remote logs; confirm the relevant instance/project/environment and keep token,
header and content values out of summaries. Prefer existing `contentful.*` events.

Use a sandbox for authorized upload/debugging. Match local sources to its code
version, resume paused requests and end the session afterward. Do not change remote
preferences, import metadata, deploy code or start a watcher merely to validate a
local change. Do not inspect or print resolved credentials as a connection test.

## Optional MCP

The [official B2C MCP toolsets](https://salesforcecommercecloud.github.io/b2c-developer-tooling/mcp/toolsets.html)
expose documentation/skills and connected logs/debugging/deployment. CLI installation
alone does not make MCP tools available in an assistant. Use the already configured
server when present; otherwise use the pinned CLI for documentation, or follow the
[client-specific MCP setup](https://salesforcecommercecloud.github.io/b2c-developer-tooling/mcp/)
when connecting is requested.
Do not add user-level MCP configuration or install plugins as a side effect of a
code edit. No MCP server or developer configuration belongs in `package/`.

## Editor and build details

For tooling changes, inspect `.vscode/settings.json` / `extensions.json`,
`Taskfile.yml`, `tools/typescript/` and `tools/validation/` rather than expanding
consumer setup docs with their implementation. Keep schema registration explicit:
pipeline XML has no bundled XSD but still needs well-formedness/reference checks.
The repository build compiles cartridges, not a full consumer Storefront Next application.
Generated Script API types and all tooling configuration remain outside CAP inputs.
