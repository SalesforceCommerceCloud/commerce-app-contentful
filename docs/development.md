# Development and validation

[Quick start](../README.md) · [Sandbox development](sandbox-development.md)

Use this guide when building or changing the Commerce App itself. To integrate it
with a storefront, start with [configuration](configuration.md).

## Setup

Use Node.js **22.16+ on the 22.x release line, or 24+**:

```sh
npm ci
npm run build
```

Local checks require no sandbox credentials. The build assembles the installable
CAP in `dist/package/`. `package/` and `src/package/` are source inputs; install
only the assembled CAP or a ZIP produced by `npm run package`.

## Common commands

Run these at the repository root:

| Command                                     | Purpose                                              |
| ------------------------------------------- | ---------------------------------------------------- |
| `npm run build`                             | Compile, assemble and validate the CAP.              |
| `npm run package`                           | Build and create the CAP ZIP in `dist/`.             |
| `npm run install:storefront -- <directory>` | Copy the overlay into an existing SFNext repository. |
| `npm run lint`                              | Check formatting, lint rules and ISML.               |
| `npm run lint:fix`                          | Apply ESLint fixes.                                  |
| `npm run format`                            | Format supported source files and templates.         |
| `npm test`                                  | Build and run the complete test suite.               |
| `npm run test:coverage`                     | Run tests with the required 100% coverage gates.     |

For a complete local release check, share one build across tests and packaging:

```sh
npm exec -- task test:coverage test:coverage:management package
```

Use `npm exec -- task --list` to discover other checks. Run the build before using
standalone artifact validators such as `npm exec -- task validate:xml`, which
inspect existing output. Do not run separate build/test processes concurrently in
one checkout; they share output directories.

## SFNext compatibility

The integration requires **SFNext template 2026.7.0 or later** and
`@salesforce/storefront-next-runtime` **1.1.0 or later**. The CAP minimum uses the
customer template version, not the SDK package version. ECOM code must use
compatibility mode **22.7 or later**.

After copying the overlay, run the target storefront's build and typecheck.
Customized storefronts and the supplied [demonstrations](contentful-demos.md)
may need adjustments to their native component imports and props.

## Verify in a storefront and sandbox

Local tests do not replace a consumer SFNext build or native Business Manager
verification. Before releasing changes, check the affected workflows:

- CAP installation, connection setup and site-specific credentials.
- Picker permissions, selection, saving and publishing in Page Designer.
- Storefront rendering, images/video, CSP and Live Preview.
- Site isolation and any affected install/uninstall behavior.

See [sandbox development](sandbox-development.md) for cartridge uploads and debugging,
and [troubleshooting](debugging.md) for diagnostics. Contributor implementation
and test conventions live in [AGENTS.md](../AGENTS.md) which routes to the relevant scoped guides.
