"use strict";

/**
 * Shared developer tooling for the About Us and homepage seed commands, not an MRT module.
 * The seeders own schemas/source extraction; this module owns private CMA transport,
 * target discovery and creation/resume. runDemo is the CLI boundary; apply is injectable
 * for offline tests. Neither entry point updates existing editorial content or deploys code.
 */

const fs = require("node:fs/promises");
const path = require("node:path");
const { isDeepStrictEqual } = require("node:util");

/** Only deliberately authored, credential-free messages may cross the CLI error boundary. */
class DemoError extends Error {}
const link = (id, linkType = "Entry") => ({ sys: { type: "Link", linkType, id } });
// Localized scalar definition; callers can select Text, Boolean or Integer as well as Symbol.
const text = (id, name, type = "Symbol", required = false) => ({
    id,
    name,
    type,
    localized: true,
    required,
    validations: [],
});
function reference(id, name, types, array = false) {
    const definition = { type: "Link", linkType: "Entry", validations: [{ linkContentType: types }] };
    return array
        ? { id, name, type: "Array", localized: true, required: true, validations: [], items: definition }
        : { ...definition, id, name, localized: true, required: true };
}
const image = (id, name) => ({
    id,
    name,
    type: "Link",
    linkType: "Asset",
    localized: true,
    required: false,
    validations: [{ linkMimetypeGroup: ["image"] }],
});
// Blueprints keep ordinary values; CMA writes need one locale-keyed object per field.
const localized = (fields, locale) =>
    Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { [locale]: value }]));
// Publication increments sys.version. A larger gap means there are unpublished edits.
const published = (item) =>
    Number.isInteger(item.sys?.publishedVersion) && item.sys.version === item.sys.publishedVersion + 1;
/** Compare authored schema properties, normalizing omitted CMA defaults and excluding server metadata. */
function schema(item) {
    const field = (value) => ({
        id: value.id,
        name: value.name,
        type: value.type,
        localized: !!value.localized,
        required: !!value.required,
        validations: value.validations || [],
        ...(value.linkType ? { linkType: value.linkType } : {}),
        ...(value.items
            ? {
                  items: {
                      type: value.items.type,
                      linkType: value.items.linkType,
                      validations: value.items.validations || [],
                  },
              }
            : {}),
        disabled: !!value.disabled,
        omitted: !!value.omitted,
    });
    return { name: item.name, displayField: item.displayField, fields: item.fields.map(field) };
}

/**
 * Build a request function scoped to one credential and explicit Management/upload hosts.
 * Redirects are rejected to avoid forwarding authorization; errors expose only method,
 * resource path and status, never upstream bodies/headers or raw fetch exceptions.
 * GET 404 means absent. Successful requests require JSON unless the caller explicitly
 * permits the asset-processing endpoint's empty 204 response. Writes are never retried:
 * a lost response does not prove the mutation failed, so stable-ID readback must decide.
 */
function managementRequest(options, dependencies = {}) {
    const fetch = dependencies.fetch || globalThis.fetch;
    const host = options.host || "api.contentful.com";
    const uploadHost = options.uploadHost || host.replace(/^api\./, "upload.");
    const origin = (value) => {
        const url = new URL(`https://${value}`);
        if (url.host !== value || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
            throw new DemoError("API hosts must be hostnames, optionally with a port.");
        }
        return url.origin;
    };
    const api = origin(host),
        upload = origin(uploadHost);
    if (!options.token?.trim()) {
        throw new DemoError("Set CONTENTFUL_CMA_TOKEN in an untracked environment, never on the command line.");
    }
    async function call(route, method = "GET", body, extra = {}, { uploadFile = false, emptyResponse = false } = {}) {
        let response;
        try {
            response = await fetch(`${uploadFile ? upload : api}${route}`, {
                method,
                redirect: "error",
                signal: AbortSignal.timeout(15000),
                headers: {
                    Authorization: `Bearer ${options.token}`,
                    "Content-Type": uploadFile
                        ? "application/octet-stream"
                        : "application/vnd.contentful.management.v1+json",
                    ...extra,
                },
                ...(body === undefined ? {} : { body: uploadFile ? body : JSON.stringify(body) }),
            });
        } catch {
            throw new DemoError(
                `Contentful ${method} failed for ${route}; inspect stable IDs before retrying any writes.`,
            );
        }
        if (method === "GET" && response.status === 404) {
            return null;
        }
        if (!response.ok) {
            throw new DemoError(
                `Contentful ${method} returned HTTP ${response.status} for ${route}. No automatic write retry was attempted.`,
            );
        }
        // Asset processing acknowledges asynchronously with 204; subsequent GETs establish readiness.
        if (emptyResponse && response.status === 204) {
            return;
        }
        try {
            return await response.json();
        } catch {
            throw new DemoError(`Invalid JSON for ${method} ${route}; inspect stable IDs before retrying.`);
        }
    }
    return call;
}

/**
 * Apply a source-derived plan using creation/resume only, without rollback or blind upserts.
 *
 * Plan contract: { locale, models, assets, entries }. Assets have stable IDs, local WebP
 * paths, titles and fingerprint descriptions. Entries contain unlocalized fields and
 * their model IDs; blueprint authors must order them children-first, with the page last.
 * Models may reference each other because all types are created before any activation.
 *
 * All existing resources are checked before the first mutation. Matching published
 * resources are reused; matching unpublished drafts can resume. Editorial/schema edits
 * stop the run. The operation is not atomic: failure leaves completed resources in place.
 * The receipt proves CMA readback, not Delivery CDN visibility or storefront correctness.
 * dependencies supplies fetch/pause/progress for network-free behavioral tests.
 */
async function apply(plan, options, dependencies = {}) {
    const pause = dependencies.pause || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    const progress = dependencies.progress || (() => {});
    const resourceId = (value) => {
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(value || "")) {
            throw new DemoError("Specify the target --space-id and --environment-id explicitly.");
        }
        return encodeURIComponent(value);
    };
    const space = resourceId(options.spaceId),
        environment = resourceId(options.environmentId);
    const call = managementRequest(options, dependencies);
    const base = `/spaces/${space}/environments/${environment}`;
    const target = await call(base);
    if (!target) {
        throw new DemoError("The specified environment is unavailable or inaccessible.");
    }
    // Resolve aliases once, then pin all writes to the concrete environment to avoid a retarget mid-run.
    const concrete = target.sys?.id;
    if (!concrete) {
        throw new DemoError("Contentful did not identify the target environment.");
    }
    const pinned = `/spaces/${space}/environments/${resourceId(concrete)}`;
    // Required localized fields must exist in the default locale before new entries can
    // publish. Recheck the pinned target, including every locale page, after selection.
    const locales = await discovery(options, dependencies)(`${pinned}/locales`);
    const defaultLocale = locales.find((item) => item.default)?.code;
    if (defaultLocale !== plan.locale) {
        throw new DemoError(
            "This default-page seeder requires --locale to match the Contentful default locale. No writes were made.",
        );
    }
    progress("target", { spaceId: options.spaceId, environmentId: concrete, locale: plan.locale });
    // Read the entire planned set before creating anything: a conflict on the last asset
    // must stop this run before even its first model is written. Published edits also conflict.
    const existingModels = new Map(),
        existingEntries = new Map();
    for (const model of plan.models) {
        const existing = await call(`${pinned}/content_types/${model.id}`);
        if (
            existing &&
            (!isDeepStrictEqual(schema(existing), schema(model)) ||
                (existing.sys.publishedVersion && !published(existing)))
        ) {
            throw new DemoError(`Content type collision: ${model.id}. Existing definitions/edits are not overwritten.`);
        }
        existingModels.set(model.id, existing);
    }
    for (const entry of plan.entries) {
        const existing = await call(`${pinned}/entries/${entry.id}`);
        if (
            existing &&
            (existing.sys.contentType?.sys.id !== entry.model ||
                !isDeepStrictEqual(existing.fields, localized(entry.fields, plan.locale)) ||
                (existing.sys.publishedVersion && !published(existing)))
        ) {
            throw new DemoError(`Entry collision: ${entry.id}. Existing content/edits are not overwritten.`);
        }
        existingEntries.set(entry.id, existing);
    }
    const existingAssets = new Map();
    for (const definition of plan.assets) {
        const asset = await call(`${pinned}/assets/${resourceId(definition.id)}`);
        const fields = localized({ title: definition.title, description: definition.description }, plan.locale);
        if (
            asset &&
            (!isDeepStrictEqual(asset.fields.title, fields.title) ||
                !isDeepStrictEqual(asset.fields.description, fields.description) ||
                (asset.sys.publishedVersion && !published(asset)))
        ) {
            throw new DemoError(`Asset collision: ${definition.id}. Existing assets/edits are not overwritten.`);
        }
        existingAssets.set(definition.id, asset);
    }
    // Creation and activation are separate passes so linked type validations can resolve.
    for (const model of plan.models) {
        if (!existingModels.get(model.id)) {
            const { id, ...body } = model;
            existingModels.set(id, await call(`${pinned}/content_types/${id}`, "PUT", body));
            progress("model_created", { id });
        }
    }
    // All referenced types must exist before activation.
    for (const model of plan.models) {
        const item = existingModels.get(model.id);
        if (!published(item)) {
            await call(`${pinned}/content_types/${model.id}/published`, "PUT", undefined, {
                "X-Contentful-Version": String(item.sys.version),
            });
        }
        const verified = await call(`${pinned}/content_types/${model.id}`);
        if (!verified || !published(verified) || !isDeepStrictEqual(schema(verified), schema(model))) {
            throw new DemoError(`Model readback failed: ${model.id}`);
        }
    }
    // Complete every image before publishing entries that reference it. Reuse an existing
    // draft's upload/processed file rather than creating another upload during recovery.
    // Fingerprint descriptions identify the planned source bytes; we do not download and
    // compare remote file bytes. These seeders supply WebP images only.
    for (const definition of plan.assets) {
        let asset = existingAssets.get(definition.id);
        const assetFields = localized({ title: definition.title, description: definition.description }, plan.locale);
        if (!asset) {
            const bytes = await fs.readFile(definition.imagePath);
            const uploaded = await call(`/spaces/${space}/uploads`, "POST", bytes, {}, { uploadFile: true });
            asset = await call(`${pinned}/assets/${definition.id}`, "PUT", {
                fields: {
                    ...assetFields,
                    file: {
                        [plan.locale]: {
                            fileName: path.basename(definition.imagePath),
                            contentType: "image/webp",
                            uploadFrom: link(uploaded.sys.id, "Upload"),
                        },
                    },
                },
            });
            progress("asset_created", { id: definition.id });
        }
        if (!asset.fields.file?.[plan.locale]?.url) {
            await call(
                `${pinned}/assets/${definition.id}/files/${encodeURIComponent(plan.locale)}/process`,
                "PUT",
                undefined,
                { "X-Contentful-Version": String(asset.sys.version) },
                { emptyResponse: true },
            );
            // Processing is asynchronous; only a subsequent asset GET establishes its URL
            // and current version for publication. A bounded wait can be resumed next run.
            for (let attempt = 0; attempt < 20; attempt++) {
                asset = await call(`${pinned}/assets/${definition.id}`);
                if (asset?.fields.file?.[plan.locale]?.url) {
                    break;
                }
                await pause(500);
            }
        }
        if (!asset?.fields.file?.[plan.locale]?.url) {
            throw new DemoError("The demo image is still processing. Inspect its state before resuming.");
        }
        if (!published(asset)) {
            await call(`${pinned}/assets/${definition.id}/published`, "PUT", undefined, {
                "X-Contentful-Version": String(asset.sys.version),
            });
        }
        asset = await call(`${pinned}/assets/${definition.id}`);
        if (!asset || !published(asset)) {
            throw new DemoError("Published asset readback failed.");
        }
    }
    // Blueprints supply dependency order, not just display order: children publish before
    // their parents. Version headers use the fetched/created draft, and readback checks
    // exact fields so a success response alone cannot claim the intended state was saved.
    for (const entry of plan.entries) {
        const route = `${pinned}/entries/${entry.id}`;
        let item = existingEntries.get(entry.id);
        if (!item) {
            item = await call(
                route,
                "PUT",
                { fields: localized(entry.fields, plan.locale) },
                { "X-Contentful-Content-Type": entry.model },
            );
            progress("entry_created", { id: entry.id });
        }
        if (!published(item)) {
            await call(`${route}/published`, "PUT", undefined, { "X-Contentful-Version": String(item.sys.version) });
        }
        const verified = await call(route);
        if (
            !verified ||
            !published(verified) ||
            !isDeepStrictEqual(verified.fields, localized(entry.fields, plan.locale))
        ) {
            throw new DemoError(`Entry readback failed: ${entry.id}`);
        }
    }
    return {
        spaceId: options.spaceId,
        environmentId: concrete,
        locale: plan.locale,
        models: plan.models.map((item) => item.id),
        entries: plan.entries.map((item) => item.id),
        assetIds: plan.assets.map((asset) => asset.id),
        pageId: plan.entries.at(-1).id,
    };
}

/**
 * Lazily build a GET-only collection reader. Offline planning never initializes transport
 * or requires a token. Offset pagination follows the reported total, failing on incomplete
 * pages rather than mistaking them for a complete choice list; no returned next URL is used.
 */
function discovery(options, dependencies = {}) {
    let call;
    return async (route) => {
        call ??= managementRequest(options, dependencies);
        const items = [];
        let total;
        do {
            const page = await call(`${route}?limit=100&skip=${items.length}`);
            if (!Array.isArray(page?.items) || !Number.isInteger(page.total) || page.total < 0) {
                throw new DemoError(`Invalid Contentful collection for ${route}.`);
            }
            total = page.total;
            if (!page.items.length && items.length < total) {
                throw new DemoError(`Incomplete Contentful collection for ${route}.`);
            }
            items.push(...page.items);
        } while (items.length < total);
        return items;
    };
}

/**
 * Resolve missing inputs in dependency order: space -> environment/alias -> default locale.
 * Apply mode lists CMA choices; plan-only mode asks for local locale text without network.
 * Explicit flags bypass their prompts, and noninteractive runs require all missing flags.
 * Discovery proves read access only; apply still verifies target identity and write results.
 * ask/list/announce are injected so selection, cancellation and auto-selection are testable.
 */
async function collectInputs(values, { interactive, ask, list, announce = () => {} }) {
    const result = { ...values };
    const fields = values.apply
        ? [
              ["space-id", "Space"],
              ["environment-id", "Environment"],
              ["locale", "Locale"],
          ]
        : [["locale", "Storefront locale (for example, en-US)"]];
    for (const [key, label] of fields) {
        if (result[key]?.trim()) {
            continue;
        }
        if (!interactive) {
            throw new DemoError(`Specify --${key}; prompting requires an interactive terminal.`);
        }
        let choices;
        if (values.apply) {
            const space = `/spaces/${encodeURIComponent(result["space-id"])}`;
            if (key === "space-id") {
                choices = (await list("/spaces")).map((item) => ({
                    id: item.sys.id,
                    label: `${item.name} (${item.sys.id})`,
                }));
            } else if (key === "environment-id") {
                const environments = await list(`${space}/environments`);
                // sys.id is authoritative; names can equal an alias without identifying the same target.
                choices = environments.map((item) => ({
                    id: item.sys.id,
                    label: `${item.name} (${item.sys.id}) — Environment`,
                }));
                const aliases = await list(`${space}/environment_aliases`);
                // Prefer an alias label when both collections expose the same addressable ID;
                // the environment display name is never used as its API identifier.
                const aliasIds = new Set(aliases.map((item) => item.sys.id));
                choices = choices.filter((item) => !aliasIds.has(item.id));
                choices.push(...aliases.map((item) => ({ id: item.sys.id, label: `${item.sys.id} — Alias` })));
            } else {
                const locales = await list(
                    `${space}/environments/${encodeURIComponent(result["environment-id"])}/locales`,
                );
                // Required localized fields must exist in the default locale before these new entries can publish.
                choices = locales
                    .filter((item) => item.default)
                    .map((item) => ({
                        id: item.code,
                        label: `${item.name} (${item.code}) — Default locale (required by this demo)`,
                    }));
            }
            choices.sort((a, b) => a.label.localeCompare(b.label));
            if (!choices.length) {
                throw new DemoError(`No selectable ${label.toLowerCase()} values are available with this credential.`);
            }
        }
        if (key === "locale" && choices?.length === 1) {
            result.locale = choices[0].id;
            announce(`Using locale: ${choices[0].label}`);
            continue;
        }
        const prompt = choices
            ? `${label}:\n${choices.map((item, index) => `  ${index + 1}. ${item.label}`).join("\n")}\nSelect a number: `
            : `${label}: `;
        do {
            const answer = await ask(prompt);
            if (answer === undefined) {
                throw new DemoError("Demo setup cancelled before provisioning.");
            }
            const selection = answer.trim();
            if (choices) {
                result[key] = /^[1-9]\d*$/.test(selection) ? choices[Number(selection) - 1]?.id : undefined;
            } else {
                result[key] = selection;
            }
        } while (!result[key]);
    }
    return result;
}

/**
 * CLI orchestration shared by both npm commands. blueprint(root, locale) reads only local
 * sources and returns the apply plan; command is the npm script name printed by --help.
 * Secrets come solely from the calling process environment (no implicit dotenv loading).
 * Optional --output is a review artifact, never a later apply input: each invocation rebuilds
 * from current source, and only --apply crosses into remote creation/publication.
 */
async function runDemo({ blueprint, command }, args = process.argv.slice(2)) {
    let { values } = require("node:util").parseArgs({
        args,
        options: {
            storefront: { type: "string" },
            locale: { type: "string" },
            "space-id": { type: "string" },
            "environment-id": { type: "string" },
            host: { type: "string" },
            "upload-host": { type: "string" },
            output: { type: "string" },
            apply: { type: "boolean" },
            help: { type: "boolean" },
        },
    });
    if (values.help) {
        console.log(
            `npm run ${command} -- --storefront ROOT [--locale LOCALE] [--output PLAN.json] [--apply --space-id SPACE --environment-id ENV --host api.contentful.com --upload-host upload.contentful.com]. Missing apply targets are selected from Contentful in Space -> Environment -> Locale order; local planning prompts for locale only.`,
        );
        return;
    }
    if (!values.storefront) {
        throw new DemoError("Specify --storefront. Use --help for the full command.");
    }
    // Create readline only if a prompt is needed, and close it even on cancellation/errors.
    let terminal;
    let lines;
    try {
        values = await collectInputs(values, {
            interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
            announce: (message) => console.log(message),
            list: discovery({
                token: process.env.CONTENTFUL_CMA_TOKEN,
                host: values.host,
                uploadHost: values["upload-host"],
            }),
            ask: async (question) => {
                if (!terminal) {
                    terminal = require("node:readline").createInterface({
                        input: process.stdin,
                        output: process.stdout,
                    });
                    lines = terminal[Symbol.asyncIterator]();
                }
                terminal.setPrompt(question);
                terminal.prompt();
                const line = await lines.next();
                return line.done ? undefined : line.value;
            },
        });
    } finally {
        terminal?.close();
    }
    // Keep local preparation before any remote mutation; exclusive output creation protects
    // an existing review artifact from accidental replacement.
    const plan = await blueprint(values.storefront, values.locale);
    if (values.output) {
        await fs.writeFile(values.output, `${JSON.stringify(plan, null, 2)}\n`, { flag: "wx" });
    }
    console.log(
        JSON.stringify({
            event: "contentful.demo.plan",
            locale: plan.locale,
            sourcePageId: plan.sourcePageId,
            modelCount: plan.models.length,
            entryCount: plan.entries.length,
            assetCount: plan.assets.length,
        }),
    );
    if (!values.apply) {
        return;
    }
    const receipt = await apply(
        plan,
        {
            spaceId: values["space-id"],
            environmentId: values["environment-id"],
            host: values.host,
            uploadHost: values["upload-host"],
            token: process.env.CONTENTFUL_CMA_TOKEN,
        },
        {
            progress: (stage, metadata) =>
                console.log(JSON.stringify({ event: `contentful.demo.${stage}`, ...metadata })),
        },
    );
    console.log(JSON.stringify({ event: "contentful.demo.verified", ...receipt }));
}

/** Preserve safe operational errors; filesystem/network/programming exceptions may contain secrets or content. */
function handleFailure(error) {
    console.error(
        error instanceof DemoError
            ? error.message
            : "Demo setup failed. Check local inputs and inspect remote stable IDs before resuming.",
    );
    process.exitCode = 1;
}
module.exports = { DemoError, link, text, reference, image, apply, collectInputs, discovery, runDemo, handleFailure };
