#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { XMLParser } = require("fast-xml-parser");
const { validateProject } = require("@commerce-klaus/sfcc-module-resolver/project");

function filesUnder(directory) {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(directory, entry.name);
        return entry.isDirectory() ? filesUnder(file) : [file];
    });
}

async function validateCartridges(root) {
    const { findBundledXmlSchema, readRootElement } = await import("@salesforce/b2c-tooling-sdk/xml-validation");
    const files = filesUnder(path.join(root, "package"));
    const errors = [];
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", processEntities: false });
    const cartridges = files
        .filter((file) => path.basename(file) === "package.json" && file.includes(`${path.sep}cartridges${path.sep}`))
        .map((file) => path.dirname(file));
    const project = validateProject({
        cartridgesDir: path.join(root, "package/cartridges"),
        cartridgeRoots: cartridges,
    });
    errors.push(
        ...project.diagnostics
            .filter((entry) => entry.severity === "error")
            .map((entry) => `${entry.file}: ${entry.message}`),
    );
    const requireExisting = (source, target) => {
        if (!fs.existsSync(target)) {
            errors.push(`${path.relative(root, source)}: missing reference ${path.relative(root, target)}`);
        }
    };
    const all = (value) => {
        if (value == null) {
            return [];
        }
        return Array.isArray(value) ? value : [value];
    };
    function walk(value, visit) {
        if (!value || typeof value !== "object") {
            return;
        }
        for (const [name, children] of Object.entries(value)) {
            for (const child of all(children)) {
                visit(name, child);
                walk(child, visit);
            }
        }
    }
    for (const file of files.filter((file) => file.endsWith(".xml"))) {
        const source = fs.readFileSync(file, "utf8");
        // Standard well-formedness and XSD checks run first via b2c validate.
        const xml = parser.parse(source);
        const element = readRootElement(Buffer.from(source));
        // Legacy pipeline XML has no bundled XSD; every other skipped document
        // must fail rather than silently escaping schema validation.
        if (!findBundledXmlSchema(element?.namespace, element?.localName) && !xml.pipeline) {
            errors.push(`${path.relative(root, file)}: unrecognized XML document; register its schema`);
            continue;
        }
        // Require public view endpoints to deliver an interaction or stop after
        // writing a response. Reserve end nodes for helper branches that return
        // to a pipeline caller.
        if (xml.pipeline && xml.pipeline["@type"] === "view") {
            for (const branch of all(xml.pipeline.branch)) {
                const nodes = all(branch.segment).flatMap((segment) => all(segment.node));
                const start = nodes.find((node) => node["start-node"] !== undefined)?.["start-node"];
                const terminal = nodes.at(-1);
                const hasResponseNode = nodes.some(
                    (node) => Object.hasOwn(node, "interaction-node") || Object.hasOwn(node, "stop-node"),
                );
                if (
                    start &&
                    start["@call-mode"] !== "private" &&
                    terminal &&
                    Object.hasOwn(terminal, "end-node") &&
                    !hasResponseNode
                ) {
                    errors.push(
                        `${path.relative(root, file)}: public view branch ${branch["@basename"]} must finish with interaction-node or stop-node, not end-node`,
                    );
                }
            }
        }
        const cartridge = cartridges.find((directory) => file.startsWith(directory + path.sep));
        if (!cartridge) {
            continue;
        }
        const base = path.join(cartridge, "cartridge");
        walk(xml, (name, node) => {
            if (!node || typeof node !== "object") {
                return;
            }
            if (name === "config-property" && node["@key"] === "ScriptFile") {
                requireExisting(file, path.join(base, "scripts", node["@value"]));
            }
            if (name === "template" && node["@dynamic"] === "false") {
                requireExisting(file, path.join(base, "templates/default", `${node["@name"]}.isml`));
            }
            if (name === "exec" && node["@pipeline"]) {
                const pipeline = path.join(base, "pipelines", `${node["@pipeline"]}.xml`);
                requireExisting(file, pipeline);
                if (fs.existsSync(pipeline)) {
                    const definition = parser.parse(fs.readFileSync(pipeline, "utf8"));
                    const branches = all(definition.pipeline?.branch);
                    if (!branches.some((branch) => branch["@basename"] === node["@node"])) {
                        errors.push(`${file}: unknown pipeline branch ${node["@node"]}`);
                    }
                }
            }
            if (name === "pipeline" && node["@name"]) {
                requireExisting(file, path.join(base, "pipelines", `${node["@name"]}.xml`));
            }
        });
    }
    return errors;
}

if (require.main === module) {
    validateCartridges(process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, "../../dist"))
        .then((errors) => {
            for (const error of errors) {
                console.error(error);
            }
            process.exitCode = errors.length ? 1 : 0;
            if (!errors.length) {
                console.log("Cartridge XML policy, pipeline/template references and project registrations are valid.");
            }
        })
        .catch((error) => {
            console.error(error);
            process.exitCode = 1;
        });
}
module.exports = { validateCartridges };
