# B2C Editor and Sandbox Development

[Development checks](development.md) · [Troubleshooting](debugging.md)

These workflows are for changing the B2C Commerce cartridges. Run commands from the CAP
source repository after `npm ci` and `npm run build`.

## Editor Setup

Install the recommended extensions in `.vscode/extensions.json`. The Salesforce
B2C Commerce extension provides ISML formatting, Script API completion, code
synchronization, and debugging. Use it for ISML rather than an HTML/XML formatter.
See the [official extension guide](https://salesforcecommercecloud.github.io/b2c-developer-tooling/vscode-extension/)
for installation and connection settings. Editor diagnostics supplement the
[local validation commands](development.md#common-commands).

## Select a Sandbox

Use a private CLI/editor configuration outside the repository. Do not commit
credentials. The following examples assume an instance named `dev`:

```sh
export SFCC_CONFIG=/absolute/path/to/private/dw.json
```

Select the same instance in the editor. Cartridge uploads need WebDAV access;
code-version discovery/activation can also require OAuth. The debugger requires
a Business Manager username and a **WebDAV File Access and UX Studio** access key
as the password, plus debugger permissions; OAuth alone is insufficient.
These developer credentials are separate from Contentful API keys and MRT secrets.

## Manual B2C Commerce Deployment

For a local build, follow [development setup](development.md#setup), then install
the assembled CAP on the target sandbox site:

```sh
npm exec -- b2c cap install ./dist/package --site-id YOUR_SITE_ID
```

Install only the assembled `dist/package/` or a ZIP created by `npm run package`,
never the repository root or incomplete source inputs.

If deploying cartridges and metadata manually instead, import the metadata and
services under `dist/package/impex/install/` (relative to the repository root).
Deploy both compiled cartridges from `dist/package/cartridges/` into the same
active code version and assign these paths:

| Cartridge        | Path Assignment        |
| ---------------- | ---------------------- |
| `int_contentful` | Target storefront site |
| `bm_contentful`  | Business Manager       |

The site cartridge need not also be assigned to BM; the editor explicitly imports
its shared service. See [troubleshooting](debugging.md) for registration failures.

## Cartridge Upload/Watch

Install the CAP on the development site first, then start the watcher:

```sh
npm exec -- task dev:watch -- --instance dev --code-version YOUR_DEV_CODE_VERSION
```

The watcher transfers built files from `dist/package/cartridges/`. Rebuild after
source changes, and use Ctrl+C to stop watching. It does not install the CAP,
import preference/service metadata, activate a code version, or deploy Storefront Next.
Use the appropriate installation/import workflow for metadata changes; for
storefront changes, recopy the overlay and rebuild the storefront.

[Code watch reference](https://salesforcecommercecloud.github.io/b2c-developer-tooling/cli/code.html#b2c-code-watch).

## Debug Server-Side B2C Commerce Code

Use the extension's **B2C Script Debugger**, or start the terminal debugger:

```sh
npm exec -- task debug:cartridges -- --instance dev
```

Map sources to `dist/package/cartridges/`, matching the sandbox code version.
Trigger the BM action, inspect it, and resume paused requests before ending the
session. Do not share credentials, headers, or full content responses.

This debugs B2C Commerce on the instance. Use the storefront's tooling for React/MRT.
See the [debugger guide](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/script-debugger.html)
and [CLI log workflows](debugging.md#cli-log-workflows).
