# B2C editor and sandbox development

[Development checks](development.md) · [Troubleshooting](debugging.md)

The repository pins `@salesforce/b2c-cli` as a root development dependency. Run
`npm ci` with Node 22.16+ on the 22.x line, or 24+, then `npm run build` for local
validation. The commands below use that pinned CLI through Task operations. Remote
workflows are separate from the local build; none starts automatically.

## Editor setup

Open this repository root in VS Code or a compatible editor and install the
recommended extensions from `.vscode/extensions.json`:

| Extension                                               | Purpose                                                                                                               |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Salesforce B2C Commerce (`Salesforce.b2c-vs-extension`) | ISML formatting, completion and diagnostics; Script API IntelliSense; sandbox debugging and code synchronization.     |
| Prettier (`esbenp.prettier-vscode`)                     | Formatting for supported JS/TS, JSON, CSS, Markdown, YAML and XML, using the repository configuration and XML plugin. |
| XML (`redhat.vscode-xml`)                               | XSD-based XML diagnostics and completion alongside the B2C extension's schema associations.                           |
| ESLint (`dbaeumer.vscode-eslint`)                       | Surface repository lint rules while editing.                                                                          |

`.vscode/settings.json` selects Prettier for supported files and the B2C extension
for ISML, with format on save. It does not associate `.isml` with HTML or XML;
Prettier continues to exclude templates and the files listed in `.prettierignore`.
To avoid competing ISML formatters, select the Salesforce formatter for this
workspace if another extension is installed. XML formatting preserves text
whitespace according to our Prettier configuration; XML validation uses XSDs.

Use **Tasks: Run Build Task** for **Contentful: Build CAP**, or **Tasks: Run Task**
for **Contentful: Format supported files**. Editor formatting/diagnostics complement
`npm run build`; they do not replace it. The editor extension and CLI have separate
release lifecycles, so consult the installed extension's settings/help when needed.

The B2C extension supplies Script API IntelliSense. The build uses TypeScript and Commerce Klaus
public declarations to check cartridge sources and generated metadata contracts. Keep the existing
root `Taskfile.yml`, `tsconfig.json` and grouped `src/package/cartridges/` cartridge workspace; do not add tool
configuration inside the installed CAP.

The extension contributes schema associations for common B2C metadata layouts.
Confirm that files under `package/impex/install` receive the intended schema, and
check `bm_extensions.xml` separately if its path is not associated by the installed
extension. `npm exec -- task validate:xml` remains authoritative for our explicit XSD mapping
and local references; pipeline XML receives well-formedness and reference checks without a bundled XSD.

Sources: [official IDE extension](https://salesforcecommercecloud.github.io/b2c-developer-tooling/vscode-extension/)
and [configuration/XML associations](https://salesforcecommercecloud.github.io/b2c-developer-tooling/vscode-extension/configuration.html).

## Select a sandbox

Use the same private configuration for the CLI and editor: a developer-owned
`dw.json` outside the repository (passed via `SFCC_CONFIG`), a shared CLI
configuration, or supported environment variables. The example below assumes
that configuration has an instance named `dev`. Do not commit credentials.

```sh
export SFCC_CONFIG=/absolute/path/to/private/dw.json
npm exec -- task dev:watch -- --instance dev --code-version YOUR_DEV_CODE_VERSION
```

In the B2C extension, select the intended instance from the status bar. For a
multi-root workspace, pin this repository as the B2C project root using
**B2C DX > Use as B2C Commerce Root** if auto-detection chooses another project.
Connection requirements vary: cartridge transfers need WebDAV access; code-version
discovery/activation can require OAuth. Supplying an explicit code version avoids
relying on active-version discovery for the watcher. The debugger requires a BM
username/access key and debugger permissions; OAuth alone is insufficient.

These developer credentials are separate from Contentful BM preferences and MRT
secrets (`CONTENTFUL_CDA_TOKEN`, `CONTENTFUL_PREVIEW_TOKEN` and
`CONTENTFUL_PREVIEW_SECRET`). The toolkit does not synchronize the Contentful tokens.

## Cartridge upload/watch

`npm exec -- task dev:watch` builds once, then watches `dist/package/cartridges/` and
selects `bm_contentful` and `int_contentful`. Rebuild after changing `src/` so
the watcher uploads compiled JavaScript and copied assets. It does not watch or
compile TypeScript source itself.

Run `npm run build`, install the CAP on the development site using the existing
[installation instructions](../README.md#install), then start the watcher with the
explicit sandbox and code version shown above. Reproduce BM/picker behavior in
that sandbox while editing. Use Ctrl+C to stop.

The watcher uploads cartridge edits and propagates file deletions. It does not
activate a code version, perform CAP installation, import `dist/package/impex/` metadata,
assign cartridge paths, or build/deploy SFNext. After preference/service metadata
changes, use the relevant CAP installation/import workflow while preserving site
settings. After SFNext changes, recopy the overlay and build/typecheck the consumer
storefront as described in [configuration](configuration.md).

[Official code watch reference](https://salesforcecommercecloud.github.io/b2c-developer-tooling/cli/code.html#b2c-code-watch).

## Debug server-side ECOM code

Use the B2C extension's **B2C Script Debugger** configuration in Run and Debug.
Let the installed extension generate its launch configuration and use its settings
for local cartridge source mapping. Map to emitted `dist/package/cartridges/`;
local JavaScript must match the selected instance/code version.
Keep credentials in the shared configuration rather than in launch configuration.

Alternatively, launch the interactive terminal debugger:

```sh
npm exec -- task debug:cartridges -- --instance dev
```

Set a breakpoint in `contentful/ConfigurationSave.js`, the connection health hook, or the
service callback, then trigger the corresponding BM action or picker request in
another window. Use `help`, `stack`, `vars`, `continue`, and `quit` in the REPL.
Resume paused requests and disconnect when finished. Inspect only the values
needed for diagnosis; avoid capturing credential-bearing preferences, service
headers or full content responses.

This is ECOM debugging on an instance, not local execution or a React/MRT debugger.
The bare `b2c debug` command is a DAP adapter intended for an IDE, whereas the Task
operation uses `b2c debug cli` for a terminal session.

[Official debugger guide](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/script-debugger.html).

## Logs and AI assistance

See [CLI log workflows](debugging.md#cli-log-workflows) for the `logs:ecom`,
`logs:ecom:tail`, and `logs:mrt` shortcuts. Picker failures appear as localized UI messages; use the iframe's
Network panel and ECOM server logs to investigate them.

The pinned CLI also exposes B2C documentation and agent skills without connecting
to a sandbox. For example:

```sh
npm exec -- b2c docs skill --collection b2c b2c-business-manager-extensions
npm exec -- b2c docs skill --collection storefront-next sfnext-page-designer
```

Relevant skill routing is maintained in [.ai/b2c-tooling.md](../.ai/b2c-tooling.md).
Our Contentful mapping skill retains the integration-specific contract; general
B2C/SFNext guidance does not replace it.

Optionally connect the [B2C MCP server](https://salesforcecommercecloud.github.io/b2c-developer-tooling/mcp/toolsets.html)
using the [toolkit's client-specific setup](https://salesforcecommercecloud.github.io/b2c-developer-tooling/mcp/).
It provides documentation/skills, and, with configured access, logs and live
cartridge debugging. Installing the CLI does not automatically connect an MCP
server to an assistant. Select and review the server version/configuration locally;
this repository does not auto-install or auto-start it. Documentation access needs
no instance credentials. Remote uploads, imports, mutations and debugger sessions
still require authorization for the intended target and task.
