#!/usr/bin/env node
"use strict";

const { cp, stat } = require("node:fs/promises");
const path = require("node:path");

async function main() {
    const args = process.argv.slice(2);
    if (args.length !== 1 || args[0] === "--help" || args[0] === "-h") {
        console.log("Usage: npm run install:storefront -- /path/to/sfnext-repository");
        if (args.length !== 1 || (args[0] !== "--help" && args[0] !== "-h")) {
            process.exitCode = 1;
        }
        return;
    }

    const destination = path.resolve(args[0]);
    if (!(await stat(destination)).isDirectory()) {
        throw new Error(`Destination must be an existing SFNext repository directory: ${destination}`);
    }
    const source = path.resolve(__dirname, "../package/storefront-next");
    // Merge the complete CAP overlay into the repository root. Keep unrelated files.
    await cp(source, destination, { recursive: true, force: true });
    console.log(`contentful.install.overlay_copied ${source} -> ${destination} (matching files overwritten).`);
    console.log("Mapping and model-generation skills installed in .claude/skills/.");
    console.log(
        "Register createContentfulCspContributor in src/middlewares/security-headers.server.ts (see docs/storefront-next.md).",
    );
    console.log(
        "Preview route copied: src/extensions/contentful/routes/_empty.contentful-preview.tsx (customize if needed; discovered on rebuild).",
    );
    console.log(
        "Install @contentful/live-preview@^4.10.26 in the storefront to build the supplied route; preview access/setup is documented in docs/live-preview.md.",
    );
    console.log(
        "Mapping JSON is overwritten by this overlay. Restore custom src/extensions/contentful/config/model-mappings.json from version control after copying.",
    );
    console.log(
        "In vite.config.ts, import { contentfulMappings } from './vite-plugins/contentful-mappings' and add contentfulMappings() to existing plugins (see docs/storefront-next.md#register-mapping-validation). Fresh development startups/builds validate mapping structure and renderer registration; restart development after edits.",
    );
    console.log(
        "Demo routes copied: /contentful-about-us and /contentful-home (provision content separately; see docs/contentful-demos.md).",
    );
    console.log("Next: regenerate the SFNext component registry/cartridge metadata, configure Contentful, and deploy.");
}

main().catch((error) => {
    console.error(`contentful.install.failed: ${error.message}`);
    process.exitCode = 1;
});
