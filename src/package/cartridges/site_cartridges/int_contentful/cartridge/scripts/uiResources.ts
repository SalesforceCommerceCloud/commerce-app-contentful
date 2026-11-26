"use strict";

import Resource = require("dw/web/Resource");
import StringUtils = require("dw/util/StringUtils");

/**
 * Resolve app UI copy independently of Business Manager's data-editing locale.
 * Explicit bundle names keep native Resource loading/caching, with UI region,
 * UI language, then English fallbacks. Never change the request or data locale.
 */
function msg(key: string, bundle: string, defaultMessage: string | null): string {
    const locale = request.locale.replace(/-/g, "_");
    const language = locale.split("_")[0];
    const english = Resource.msg(key, `${bundle}_en`, defaultMessage);
    const languageMessage = Resource.msg(key, `${bundle}_${language}`, english);
    return Resource.msg(key, `${bundle}_${locale}`, languageMessage);
}

/** Preserve native Java MessageFormat semantics for the app's server-formatted messages. */
const msgf: typeof Resource.msgf = function (key, bundle, defaultMessage) {
    const args: unknown[] = [msg(key, bundle, defaultMessage)];
    return StringUtils.format.apply(StringUtils, args.concat(Array.prototype.slice.call(arguments, 3)));
};

export = { msg, msgf };
