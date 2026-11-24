"use strict";
const assert = require("node:assert/strict");
const clone = (value) => JSON.parse(JSON.stringify(value));
/**
 * In-memory CMA fixture shared by both provisioning suites. Exercise actual request
 * paths, version headers and publication/readback without credentials or network.
 * Processing intentionally returns an empty 204; file readiness is simulated immediately,
 * not proof of real Contentful processing latency or schema acceptance. Failure injection
 * lets tests verify safe errors and resume behavior after partial mutations.
 */
function provider() {
    const state = new Map();
    const calls = [];
    let failure;
    const fetch = async (url, options) => {
        const route = new URL(url).pathname;
        const method = options.method;
        calls.push({ route, method, headers: options.headers });
        assert.equal(options.headers.Authorization, "Bearer private-management-token");
        assert.equal(options.redirect, "error");
        if (failure?.route === route && failure.method === method) {
            return new Response("unsafe upstream secret", { status: failure.status });
        }
        const reply = (value, status = 200) =>
            new Response(JSON.stringify(clone(value)), { status, headers: { "Content-Type": "application/json" } });
        if (route.endsWith("/environments/main")) {
            return reply({ sys: { id: "release" } });
        }
        if (route.endsWith("/locales")) {
            return reply({ total: 1, items: [{ code: "en-US", default: true }] });
        }
        if (method === "GET") {
            return state.has(route) ? reply(state.get(route)) : reply({}, 404);
        }
        if (route.endsWith("/uploads")) {
            assert.ok(Buffer.isBuffer(options.body));
            assert.equal(options.headers["Content-Type"], "application/octet-stream");
            return reply({ sys: { id: "upload" } });
        }
        if (route.endsWith("/published")) {
            const key = route.slice(0, -"/published".length);
            const item = state.get(key);
            assert.equal(options.headers["X-Contentful-Version"], String(item.sys.version));
            item.sys.publishedVersion = item.sys.version++;
            return reply(item);
        }
        if (route.endsWith("/process")) {
            const key = route.slice(0, route.indexOf("/files/"));
            const item = state.get(key);
            const file = item.fields.file["en-US"];
            delete file.uploadFrom;
            file.url = "//images.ctfassets.net/demo.webp";
            item.sys.version++;
            return new Response(null, { status: 204 });
        }
        assert.equal(method, "PUT");
        assert.equal(state.has(route), false, "Creation must never update an existing object");
        const body = JSON.parse(options.body);
        const item = {
            ...body,
            sys: {
                id: route.split("/").at(-1),
                version: 1,
                ...(options.headers["X-Contentful-Content-Type"]
                    ? { contentType: { sys: { id: options.headers["X-Contentful-Content-Type"] } } }
                    : {}),
            },
        };
        state.set(route, item);
        return reply(item);
    };
    return {
        fetch,
        state,
        calls,
        fail(value) {
            failure = value;
        },
    };
}

module.exports = { provider };
