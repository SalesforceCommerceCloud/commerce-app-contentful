# B2C Editor and Sandbox Development

[Development checks](development.md) · [Troubleshooting](debugging.md)

Use these workflows to change the B2C Commerce cartridges. Run commands from the Commerce App Package (CAP) source repository after `npm ci` and `npm run build`.

## Editor Setup

Install the recommended extensions in `.vscode/extensions.json`. The Salesforce
B2C Commerce extension provides ISML formatting, Script API completion, code
synchronization, and debugging. Use it for ISML rather than an HTML or XML formatter.
See the [official extension guide](https://salesforcecommercecloud.github.io/b2c-developer-tooling/vscode-extension/)
for installation and connection settings. Editor diagnostics supplement the
[local validation commands](development.md#common-commands).

## Select a Sandbox

Use a private CLI or editor configuration outside the repository. Don't commit credentials. The following examples assume an instance named `dev`:

```sh
export SFCC_CONFIG=/absolute/path/to/private/dw.json
```

Select the same instance in the editor. Cartridge uploads need WebDAV access. Code version discovery and activation can also require OAuth. The debugger requires a Business Manager username, a **WebDAV File Access and UX Studio** access key as the password, and debugger permissions. OAuth alone isn't sufficient.
These developer credentials are separate from Contentful API keys and MRT secrets.

## Manual B2C Commerce Deployment

For a local build, follow [development setup](development.md#setup), then install
the assembled CAP on the target sandbox site:

```sh
npm exec -- b2c cap install ./dist/package --site-id YOUR_SITE_ID
```

Install only the assembled `dist/package/` or a ZIP created by `npm run package`. Never install the repository root or incomplete source inputs.

If you deploy cartridges and metadata manually instead, import the metadata and
services under `dist/package/impex/install/` (relative to the repository root).
Deploy both compiled cartridges from `dist/package/cartridges/` into the same
active code version and assign these paths:

| Cartridge        | Path Assignment        |
| ---------------- | ---------------------- |
| `int_contentful` | Target storefront site |
| `bm_contentful`  | Business Manager       |

You don't need to assign the site cartridge to Business Manager. The editor explicitly imports its shared service. See [troubleshooting](debugging.md) for registration failures.

## Cartridge Upload and Watch

Install the CAP on the development site first, then start the watcher:

```sh
npm exec -- task dev:watch -- --instance dev --code-version YOUR_DEV_CODE_VERSION
```

The watcher transfers built files from `dist/package/cartridges/`. Rebuild after source changes, and press Ctrl+C to stop watching. The watcher doesn't install the CAP, import preference or service metadata, activate a code version, or deploy Storefront Next. For metadata changes, use the appropriate installation or import workflow. For storefront changes, recopy the overlay and rebuild the storefront.

[Code watch reference](https://salesforcecommercecloud.github.io/b2c-developer-tooling/cli/code.html#b2c-code-watch).

## Debug Server-Side B2C Commerce Code

Use the extension's **B2C Script Debugger**, or start the terminal debugger:

```sh
npm exec -- task debug:cartridges -- --instance dev
```

Map sources to `dist/package/cartridges/`, matching the sandbox code version.
Trigger the Business Manager action, inspect it, and resume paused requests before you end the session. Don't share credentials, headers, or full content responses.

This debugs B2C Commerce on the instance. Use the storefront's tooling for React and Managed Runtime.
See the [debugger guide](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/script-debugger.html)
and [CLI log workflows](debugging.md#cli-log-workflows).
