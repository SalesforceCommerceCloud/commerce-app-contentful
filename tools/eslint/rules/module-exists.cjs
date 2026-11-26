"use strict";
const path = require("node:path");
const ts = require("typescript");
const {
    inferCartridgeOrder,
    createModuleResolver,
    explainModuleResolution,
    resolveCandidateFile,
} = require("@commerce-klaus/sfcc-module-resolver/resolution");

module.exports = {
    meta: {
        type: "problem",
        docs: { description: "Require literal cartridge module references to resolve to executable files." },
        schema: [
            {
                type: "object",
                properties: {
                    cartridgesDir: { type: "string" },
                    cartridgePath: { type: "array", items: { type: "string" } },
                },
                required: ["cartridgesDir"],
                additionalProperties: false,
            },
        ],
        messages: { missing: "missing module {{id}}" },
    },
    create(context) {
        const roots = inferCartridgeOrder({ ...context.options[0], cwd: context.cwd });
        const resolve = createModuleResolver(roots);
        const file = context.filename;
        const source = file.endsWith(".ts");
        const executable = (target) => target && !target.endsWith(".d.ts");
        function exists(id) {
            const relative = id.startsWith(".");
            const runtime = relative
                ? resolveCandidateFile(path.resolve(path.dirname(file), id), id)
                : resolve(id, file);
            if (executable(runtime)) {
                return true;
            }
            if (!source) {
                return false;
            }
            // Klaus enumerates Commerce aliases/runtime paths. TypeScript's public
            // resolver supplies .js -> .ts substitution for source-only modules.
            const candidates = relative
                ? [id]
                : explainModuleResolution(id, file, roots).attempts.flatMap((attempt) => attempt.candidates);
            return candidates.some((candidate) =>
                executable(
                    ts.resolveModuleName(
                        candidate,
                        file,
                        {
                            moduleResolution: ts.ModuleResolutionKind.Node10,
                            resolveJsonModule: true,
                        },
                        ts.sys,
                    ).resolvedModule?.resolvedFileName,
                ),
            );
        }
        function check(node) {
            if (typeof node?.value === "string" && !node.value.startsWith("dw/") && !exists(node.value)) {
                context.report({ node, messageId: "missing", data: { id: node.value } });
            }
        }
        return {
            CallExpression(node) {
                if (node.callee.type === "Identifier" && node.callee.name === "require") {
                    check(node.arguments[0]);
                }
            },
        };
    },
};
