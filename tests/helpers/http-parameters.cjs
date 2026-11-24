/** Match the native HttpParameterMap: absent keys return an empty parameter, not undefined. */
function parameters(values = {}) {
    function get(key) {
        // Script API stringValue is already trimmed; raw request text belongs to rawValue.
        const value = Object.hasOwn(values, key) ? String(values[key]).trim() : null;
        return {
            rawValue: Object.hasOwn(values, key) ? String(values[key]) : null,
            stringValue: value,
            getStringValue(defaultValue = null) {
                return value === null ? defaultValue : value;
            },
        };
    }
    return new Proxy(
        { get },
        {
            get(target, key) {
                return key === "get" ? get : get(key);
            },
        },
    );
}
module.exports = { parameters };
