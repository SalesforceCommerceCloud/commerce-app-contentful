/**
 * Copyright 2026 Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

"use strict";

import Logger = require("dw/system/Logger");
import Site = require("dw/system/Site");
const logger = Logger.getLogger("contentful", "contentful");

type DiagnosticValue = string | number | boolean | null | undefined;
type DiagnosticDetails = { [key: string]: DiagnosticValue };
type LogLevel = "debug" | "info" | "warn" | "error";

/** Only caller-selected identifiers/counters are accepted; never pass config, errors or payloads. */
function log(level: LogLevel, event: string, details?: DiagnosticDetails) {
    const site = Site.getCurrent();
    const metadata = { siteId: site ? site.getID() : "unknown" };
    Object.assign(metadata, details);
    logger[level]("contentful.{0} {1}", event, JSON.stringify(metadata));
}

// Do not serialize exception messages/stacks: upstream exceptions can contain credentials or content.
function errorType(error?: { name?: string }): string {
    const name = error && error.name;
    return ["Error", "SyntaxError", "TypeError", "RangeError", "TimeoutError", "AbortError"].includes(name)
        ? name
        : "UnknownError";
}
export = { log, errorType };
