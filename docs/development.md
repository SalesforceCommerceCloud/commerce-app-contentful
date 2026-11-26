# Development and Validation

[Quick start](../README.md) · [Sandbox development](sandbox-development.md)

Use this guide when building or changing the Commerce App itself. To integrate it
with a storefront, start with [configuration](commerce-app.md).

## Setup

Use Node.js **22.16+ on the 22.x release line, or 24+**:

```sh
npm ci
npm run build
```

The build creates the installable CAP in `dist/package/`; local checks need no
sandbox credentials. See [sandbox deployment](sandbox-development.md#manual-b2c-commerce-deployment)
to install it.

## Common Commands

Run these at the repository root:

| Command                                     | Purpose                                                       |
| ------------------------------------------- | ------------------------------------------------------------- |
| `npm run build`                             | Compile, assemble, and validate the CAP.                      |
| `npm run package`                           | Build and create the CAP ZIP in `dist/`.                      |
| `npm run install:storefront -- <directory>` | Copy the overlay into an existing Storefront Next repository. |
| `npm run lint`                              | Check formatting, lint rules, and ISML.                       |
| `npm run lint:fix`                          | Apply ESLint fixes.                                           |
| `npm run format`                            | Format supported source files and templates.                  |
| `npm test`                                  | Build and run the complete test suite.                        |
| `npm run test:coverage`                     | Run tests with the required 100% coverage gates.              |

For a complete local release check, share one build across tests and packaging:

```sh
npm exec -- task test:coverage test:coverage:management package
```

Use `npm exec -- task --list` to discover other checks. Run the build before using
standalone artifact validators such as `npm exec -- task validate:xml`, which
inspect existing output. Do not run separate build/test processes concurrently in
one checkout; they share output directories.

## Storefront Next Compatibility

See the [README requirements](../README.md#requirements) for the Storefront Next template
and B2C Commerce compatibility versions. The storefront also needs
`@salesforce/storefront-next-runtime` **1.1.0 or later**. The CAP minimum uses the
customer template version, not the SDK package version.

After copying the overlay, run the target storefront's build and typecheck.
Customized storefronts and the supplied [demonstrations](contentful-demos.md)
may need adjustments to their native component imports and props.

## Verify in a Storefront and Sandbox

Local tests do not replace a consumer storefront build or native BM verification.
Before release, check the affected installation, connection, picker, rendering, and
Live Preview workflows, including site isolation.

See [sandbox development](sandbox-development.md) for cartridge uploads and debugging,
and [troubleshooting](debugging.md) for diagnostics. Contributor implementation
and test conventions live in [AGENTS.md](../AGENTS.md) which routes to the relevant scoped guides.
