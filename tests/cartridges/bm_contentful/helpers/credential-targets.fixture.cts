/** Explicit unit boundary for native credential lookup and native BM URL generation. */
export function credentialTargets() {
    return {
        "int_contentful/cartridge/scripts/services/credentials": {
            get: (_site: unknown, kind: "preview" | "delivery") => ({
                getPassword: () => (kind === "preview" ? "saved-preview" : "saved-delivery"),
                getUUID: () => (kind === "preview" ? "preview-uuid" : "delivery-uuid"),
            }),
        },
        "dw/web/URLUtils": {
            https: (route: string, parameter: string, value: string) => ({
                toString: () => `https://bm.example/${route}?${parameter}=${encodeURIComponent(value)}`,
            }),
        },
    };
}
