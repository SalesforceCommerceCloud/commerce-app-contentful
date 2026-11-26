const valid = [
    {
        name: "automatic US editor",
        preferences: {},
        expected: { inspector: false, editorOrigin: "https://app.contentful.com" },
    },
    {
        name: "EU Delivery host",
        preferences: { contentfulHost: "cdn.eu.contentful.com" },
        expected: { inspector: false, editorOrigin: "https://app.eu.contentful.com" },
    },
    {
        name: "EU Preview host",
        preferences: { contentfulPreviewHost: "preview.eu.contentful.com" },
        expected: { inspector: false, editorOrigin: "https://app.eu.contentful.com" },
    },
    {
        name: "normalized custom origin with default port",
        preferences: {
            contentfulPreviewInspector: true,
            contentfulPreviewEditorOrigin: " HTTPS://Editor.Example:443 ",
        },
        expected: { inspector: true, editorOrigin: "https://editor.example" },
    },
    {
        name: "explicit false with custom origin port",
        preferences: {
            contentfulPreviewInspector: false,
            contentfulPreviewEditorOrigin: "https://editor.example:8443",
        },
        expected: { inspector: false, editorOrigin: "https://editor.example:8443" },
    },
    {
        name: "nonboolean inspector and unset origin",
        preferences: { contentfulPreviewInspector: "false", contentfulPreviewEditorOrigin: null },
        expected: { inspector: false, editorOrigin: "https://app.contentful.com" },
    },
    {
        name: "blank origin",
        preferences: { contentfulPreviewEditorOrigin: "   " },
        expected: { inspector: false, editorOrigin: "https://app.contentful.com" },
    },
    {
        name: "IPv6 origin with maximum port",
        preferences: { contentfulPreviewEditorOrigin: "https://[::1]:65535" },
        expected: { inspector: false, editorOrigin: "https://[::1]:65535" },
    },
];
const invalid = [
    { name: "HTTP scheme", origin: "http://editor.example" },
    { name: "path", origin: "https://editor.example/" },
    { name: "credentials", origin: "https://user:password@editor.example" },
    { name: "query", origin: "https://editor.example?q=x" },
    { name: "fragment", origin: "https://editor.example#x" },
    { name: "CSP directive delimiter", origin: "https://editor.example;script-src" },
    { name: "zero port", origin: "https://editor.example:0" },
    { name: "port above maximum", origin: "https://editor.example:65536" },
    { name: "header injection", origin: "https://editor.example\r\nX-Test: bad" },
];
module.exports = { valid, invalid };
