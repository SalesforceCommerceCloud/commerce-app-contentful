# B2C editor and sandbox development

[Development checks](development.md) · [Troubleshooting](debugging.md)

These workflows are for changing the ECOM cartridges. Run commands from the CAP
source repository after `npm ci` and `npm run build`.

## Editor setup

Install the recommended extensions in `.vscode/extensions.json`. The Salesforce
B2C Commerce extension provides ISML formatting, Script API completion, code
synchronization and debugging. Use it for ISML rather than an HTML/XML formatter.
The repository also configures Prettier, ESLint and XML support.

See the [official extension guide](https://salesforcecommercecloud.github.io/b2c-developer-tooling/vscode-extension/)
for installation and connection settings. Editor diagnostics supplement the
[local validation commands](development.md#common-commands).

## Select a sandbox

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

## Cartridge upload/watch

Install the CAP on the development site first, then start the watcher:

```sh
npm exec -- task dev:watch -- --instance dev --code-version YOUR_DEV_CODE_VERSION
```

The watcher transfers built files from `dist/package/cartridges/`. Rebuild after
source changes, and use Ctrl+C to stop watching. It does not install the CAP,
import preference/service metadata, activate a code version or deploy SFNext.
Use the appropriate installation/import workflow for metadata changes; for
storefront changes, recopy the overlay and rebuild the storefront.

[Code watch reference](https://salesforcecommercecloud.github.io/b2c-developer-tooling/cli/code.html#b2c-code-watch).

## Debug server-side ECOM code

Use the extension's **B2C Script Debugger** launch configuration, or start the
interactive terminal debugger:

```sh
npm exec -- task debug:cartridges -- --instance dev
```

Map local sources to `dist/package/cartridges/` and ensure they match the selected
sandbox code version. Trigger the BM action in another window. Use `help`,
`stack`, `vars`, `continue` and `quit` as needed. Resume paused requests and
end the debugger session when finished. Avoid inspecting or sharing credentials,
request headers and complete content responses.

This debugs ECOM on the instance. Use the storefront's tooling for React/MRT.
See the [debugger guide](https://salesforcecommercecloud.github.io/b2c-developer-tooling/guide/script-debugger.html)
and [CLI log workflows](debugging.md#cli-log-workflows).
