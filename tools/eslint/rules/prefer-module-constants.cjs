"use strict";

// Deliberately conservative: only literal primitives and demonstrably read-only
// primitive arrays qualify. Objects, regexes, calls and request-derived values
// retain their per-call identity/lifetime. Moving a candidate is a reviewed edit.
function primitive(node) {
    if (node?.type === "Literal") {
        return node.value !== null && ["string", "number", "boolean"].includes(typeof node.value);
    }
    if (node?.type === "TemplateLiteral") {
        return node.expressions.length === 0;
    }
    if (node?.type === "UnaryExpression" && ["+", "-", "!", "~"].includes(node.operator)) {
        return primitive(node.argument);
    }
    return node?.type === "BinaryExpression" && primitive(node.left) && primitive(node.right);
}

function readOnlyArrayReference(reference) {
    const member = reference.identifier.parent;
    if (member.type !== "MemberExpression" || member.object !== reference.identifier || member.computed) {
        return false;
    }
    const name = member.property.name;
    if (name === "length") {
        return ![
            "AssignmentExpression",
            "UpdateExpression",
            "UnaryExpression",
            "Property",
            "ArrayPattern",
            "ForInStatement",
            "ForOfStatement",
        ].includes(member.parent.type);
    }
    const call = member.parent;
    if (call.type !== "CallExpression" || call.callee !== member) {
        return false;
    }
    if (["includes", "indexOf", "lastIndexOf", "join"].includes(name)) {
        return true;
    }
    const callback = call.arguments[0];
    return (
        ["forEach", "map", "filter", "some", "every", "find", "findIndex"].includes(name) &&
        callback?.type === "ArrowFunctionExpression" &&
        callback.params.length <= 2 &&
        callback.params.every((parameter) => parameter.type === "Identifier")
    );
}

module.exports = {
    meta: {
        type: "suggestion",
        docs: { description: "Identify function-local literal constants suitable for module scope" },
        schema: [],
        messages: {
            extract: "Move literal constant '{{name}}' to module scope (or the browser's outer IIFE).",
        },
    },
    create(context) {
        return {
            VariableDeclarator(node) {
                if (node.parent.kind !== "const" || node.id.type !== "Identifier" || !node.init) {
                    return;
                }
                const scope = context.sourceCode.getScope(node);
                const owner = scope.variableScope;
                if (owner.type !== "function" || owner.block.type === "Program") {
                    return;
                }
                const fn = owner.block;
                // A top-level browser IIFE provides the equivalent of private module scope.
                if (
                    fn.parent.type === "CallExpression" &&
                    fn.parent.callee === fn &&
                    fn.parent.parent.type === "ExpressionStatement" &&
                    fn.parent.parent.parent.type === "Program"
                ) {
                    return;
                }
                const variable = context.sourceCode.getDeclaredVariables(node)[0];
                const reads = variable.references.filter((reference) => reference.isRead());
                if (!reads.length || variable.references.some((reference) => reference.isWrite() && !reference.init)) {
                    return;
                }
                const array =
                    node.init.type === "ArrayExpression" &&
                    node.init.elements.length > 0 &&
                    node.init.elements.every(primitive);
                if (!primitive(node.init) && !(array && reads.every(readOnlyArrayReference))) {
                    return;
                }
                // Empty/default sentinels usually describe local algorithm state, not configuration.
                if (node.init.type === "Literal" && ["", 0, 1, true, false].includes(node.init.value)) {
                    return;
                }
                context.report({ node: node.id, messageId: "extract", data: { name: node.id.name } });
            },
        };
    },
};
