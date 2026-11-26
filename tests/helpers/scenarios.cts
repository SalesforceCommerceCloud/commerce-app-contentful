import type { DOMWindow } from "jsdom";

/** Provider JSON deliberately remains untrusted; production code validates its contents. */
export interface ProviderResult {
    ok: boolean;
    error?: number;
    errorMessage?: string;
    status?: string;
    object?: unknown;
}
export interface ServiceCall {
    url: URL;
    method: string;
    headers: Record<string, string>;
}
export interface ServiceRequest {
    url: string;
    method: string;
    headers: Record<string, string>;
    setURL(url: string): void;
    setRequestMethod(method: string): void;
    setAuthentication(auth: string): void;
    addHeader(name: string, value: string): void;
}
export interface ServiceCallbacks {
    createRequest(request: Partial<ServiceRequest>, config?: unknown): unknown;
    parseResponse(service: unknown, client: { text: string }): unknown;
    getRequestLogMessage(message: string): string;
    getResponseLogMessage(message: string): string;
    filterLogMessage(message: string): string;
}
export interface EditorEvent {
    type: string;
    payload?: Record<string, unknown>;
    value?: { entryId?: string; assetId?: string; [key: string]: unknown } | null;
}
export interface EditorWindow extends DOMWindow {
    subscribe(type: string, listener: (payload: unknown) => void): void;
    emit(event: EditorEvent, callback?: (event: EditorEvent) => void): void;
}
export interface FetchReply {
    ok: boolean;
    status?: number;
    headers: { get(name: string): string | null };
    json?(): Promise<unknown>;
    text?(): Promise<string>;
}
/** Browser APIs are partial simulations; keep assertions at this one adapter boundary. */
export function mockFetch(handler: (url: string, options: RequestInit) => Promise<FetchReply>): typeof fetch {
    return handler as typeof fetch;
}
export class MockXMLHttpRequest {
    status = 0;
    responseText = "";
    responseURL = "";
    onload: () => void = () => {};
    onabort?: () => void;
    onerror?: () => void;
}
export interface JsonResponse {
    status?: number;
    body?: unknown;
    responseURL?: string;
    [key: string]: unknown;
}
