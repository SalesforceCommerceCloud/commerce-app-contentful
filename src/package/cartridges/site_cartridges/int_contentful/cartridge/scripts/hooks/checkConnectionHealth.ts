"use strict";

import type ConnectionHealthCheckHooks = require("dw/commerceapps/hooks/ConnectionHealthCheckHooks");
import Status = require("dw/system/Status");
import Resource = require("dw/web/Resource");
import service = require("int_contentful/cartridge/scripts/services/cdaService");

import diagnostics = require("../diagnostics");

type HealthDetails = NonNullable<Parameters<typeof diagnostics.log>[2]>;

function status(
    level: number,
    code: string,
    messageKey: string,
    remediationKey: string | undefined,
    metadata: HealthDetails
) {
    metadata.status = code;
    metadata.reason = messageKey;
    diagnostics.log(code === "HEALTHY" ? "info" : "warn", "health.result", metadata);
    const result = new Status(level, code);
    result.addDetail("message", Resource.msg(messageKey, "contentfulHealth", null));
    if (remediationKey) {
        result.addDetail("remediation", Resource.msg(remediationKey, "contentfulHealth", null));
    }
    return result;
}

/** Lightweight, live B2C Commerce connectivity probe; an empty content-type collection is healthy. */
function checkConnectionHealth() {
    const started = Date.now();
    let config: ReturnType<typeof service.getConfig>;
    let stage = "configuration";
    function report(level: number, code: string, messageKey: string, remediationKey?: string, details?: HealthDetails) {
        const metadata = details || {};
        metadata.durationMs = Date.now() - started;
        metadata.stage = stage;
        metadata.spaceId = config && config.spaceId;
        metadata.environment = config && config.environment;
        return status(level, code, messageKey, remediationKey, metadata);
    }
    try {
        config = service.getConfig();
        if (!config.spaceId || !config.token) {
            return report(Status.ERROR, "UNHEALTHY", "health.missing", "health.configure");
        }
        stage = "content_types";
        const response = service.fetchContentTypes();
        if (!response.ok) {
            const code = response.error;
            if (code === 401 || code === 403) {
                return report(Status.ERROR, "DEGRADED", "health.auth", "health.credentials", { httpStatus: code });
            }
            if (code === 429) {
                return report(Status.ERROR, "DEGRADED", "health.rate", "health.retry", { httpStatus: code });
            }
            return report(Status.ERROR, "UNHEALTHY", "health.failed", "health.connection", {
                httpStatus: code,
            });
        }
        if (!response.object || !Array.isArray(response.object.items)) {
            return report(Status.ERROR, "UNHEALTHY", "health.invalid", "health.connection");
        }
        return report(Status.OK, "HEALTHY", "health.ok");
    } catch (error) {
        diagnostics.log("error", "health.exception", { stage, errorType: diagnostics.errorType(error) });
        // Never expose upstream exception text, tokens, or response bodies in the BM UI.
        return report(Status.ERROR, "UNHEALTHY", "health.failed", "health.connection");
    }
}

export = { checkConnectionHealth } satisfies ConnectionHealthCheckHooks;
