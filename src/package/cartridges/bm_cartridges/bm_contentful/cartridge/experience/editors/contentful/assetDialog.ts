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
import URLUtils = require("dw/web/URLUtils");
import CSRFProtection = require("dw/web/CSRFProtection");
import Resource = require("int_contentful/cartridge/scripts/uiResources");
import localization = require("../../../scripts/localization");
import diagnostics = require("int_contentful/cartridge/scripts/diagnostics");

/**
 * Pass only same-origin BM routing and the CSRF parameter name to the iframe.
 * Do not generate a CSRF token during initialization. The iframe obtains a fresh
 * browser-request token through the app's authenticated Session endpoint.
 * Contentful credentials stay on B2C Commerce. Published images are searched on demand.
 * Page Designer persists the custom attribute as { assetId }, never a string.
 * @param {dw.experience.CustomEditor} editor Page Designer editor configuration
 */
function init(editor: dw.experience.CustomEditor) {
    localization.initialize(editor);
    editor.configuration.put("dialog", true);
    try {
        editor.configuration.put("sessionUrl", URLUtils.https("ContentfulPicker-Session").toString());
        editor.configuration.put("searchUrl", URLUtils.https("ContentfulPicker-Assets").toString());
        editor.configuration.put("csrf", {
            name: CSRFProtection.getTokenName(),
        });
    } catch (error) {
        diagnostics.log("error", "picker.init_failed", { errorType: diagnostics.errorType(error) });
        editor.configuration.put("error", Resource.msg("initError", "contentfulPicker", null));
    }
}
export = { init };
