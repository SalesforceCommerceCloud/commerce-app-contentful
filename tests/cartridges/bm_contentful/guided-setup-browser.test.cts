import { model } from "./helpers/configuration-page.fixture.cjs";
import assert = require("node:assert/strict");
import { describe, test, type TestContext } from "node:test";
import { browser, tick, type SetupReply } from "./helpers/guided-setup.fixture.cjs";

type UI = ReturnType<typeof browser>;
type Fixture = Parameters<typeof browser>[0];
const control = (h: UI, selector: string) => h.document.querySelector<HTMLInputElement>(selector)!;
const element = (h: UI, selector: string) => h.document.querySelector<HTMLElement>(selector)!;
// The live-region wrapper remains present when its transient paragraph is absent.
const text = (h: UI, selector = "[data-setup-status]") => element(h, selector).textContent;
async function change(h: UI, selector: string, value: string) {
    const input = control(h, selector);
    input.value = value;
    input.dispatchEvent(new h.dom.window.Event("change"));
    await h.update();
}
async function click(h: UI, selector: string) {
    element(h, selector).click();
    await h.update();
}
async function ready(t: TestContext, fixture: Fixture = {}) {
    const h = browser(fixture);
    t.after(() => h.dom.window.close());
    await tick();
    return h;
}
async function select(h: UI) {
    await change(h, "#cf-setup-space", "space");
    await tick();
    await change(h, "#cf-setup-key", "key");
    await change(h, "#cf-setup-environment", "master");
}
async function selected(t: TestContext, fixture: Fixture = {}) {
    const h = await ready(t, fixture);
    await select(h);
    return h;
}
async function saved(t: TestContext, fixture: Fixture = {}) {
    const h = await selected(t, fixture);
    await click(h, "[data-setup-save]");
    await tick();
    return h;
}
async function failedSave(t: TestContext, code: string) {
    const h = await selected(t);
    h.failSave(code);
    await click(h, "[data-setup-save]");
    await tick();
    return h;
}
async function connectedByPat(t: TestContext) {
    const h = await ready(t, { disconnected: true });
    const pat = control(h, "[data-setup-pat]");
    pat.value = "browser-pat-secret";
    pat.dispatchEvent(new h.dom.window.Event("input"));
    await h.update();
    await click(h, "[data-setup-connect-button]");
    await tick();
    return h;
}
async function manualSave(t: TestContext, fixture: Fixture = {}) {
    const h = await ready(t, fixture);
    const original = h.document.querySelector("form")!;
    h.document.head.innerHTML = '<link rel="stylesheet" href="/bm-shell.css"><style>.bm-shell { color: blue; }</style>';
    h.document.documentElement.className = "bm-theme";
    h.document.body.className = "bm-cosmos";
    const head = h.document.head.innerHTML;
    const headNodes = Array.from(h.document.head.childNodes);
    const header = h.document.createElement("header");
    header.textContent = "BM navigation";
    h.document.body.prepend(header);
    control(h, '[name="contentfulReferenceDepth"]').value = "7";
    (element(h, "#RenderingHeading").parentElement! as HTMLDetailsElement).open = true;
    control(h, '[name="contentfulReferenceDepth"]').dispatchEvent(new h.dom.window.Event("input"));
    await h.update();
    await select(h);
    await click(h, "[data-setup-save]");
    await tick();
    return { ...h, original, head, headNodes, header };
}
interface Check {
    name: string;
    actual(h: UI): unknown;
    expected: unknown;
}

describe("Guided setup initial browser state", () => {
    const checks: Check[] = [
        {
            name: "hides the credential export before a save",
            actual: (h) => element(h, "[data-setup-export]").hidden,
            expected: true,
        },
        {
            name: "renders a space label as provider text",
            actual: (h) => h.document.querySelector<HTMLSelectElement>("#cf-setup-space")!.options[1].textContent,
            expected: "Space <name>",
        },
        {
            name: "disables key selection before a space is selected",
            actual: (h) => control(h, "#cf-setup-key").disabled,
            expected: true,
        },
        {
            name: "requires an explicit key selection",
            actual: (h) => control(h, "#cf-setup-key").required,
            expected: true,
        },
        {
            name: "disables environments before a key is selected",
            actual: (h) => control(h, "#cf-setup-environment").disabled,
            expected: true,
        },
        {
            name: "disables saving an incomplete selection",
            actual: (h) => control(h, "[data-setup-save]").disabled,
            expected: true,
        },
    ];
    for (const row of checks) {
        test(row.name, async (t) => {
            const h = await ready(t);
            assert.deepEqual(row.actual(h), row.expected);
        });
    }
    test("renders the PAT input as a password", async (t) => {
        const h = await ready(t, { disconnected: true });
        assert.equal(control(h, "[data-setup-pat]").type, "password");
    });
    test("disables Connect for an empty PAT", async (t) => {
        const h = await ready(t, { disconnected: true });
        assert.equal(control(h, "[data-setup-connect-button]").disabled, true);
    });
    test("has no status message when disconnected", async (t) => {
        const h = await ready(t, { disconnected: true });
        assert.equal(text(h), "");
    });
    test("hides discovery choices when disconnected", async (t) => {
        const h = await ready(t, { disconnected: true });
        assert.equal(element(h, "[data-setup-choices]").hidden, true);
    });
    test("links to Contentful personal access token registration", async (t) => {
        const h = await ready(t, { disconnected: true });
        assert.equal(
            h.document.querySelector<HTMLAnchorElement>(
                'a[href="https://app.contentful.com/account/profile/cma_tokens"]',
            )!.href,
            "https://app.contentful.com/account/profile/cma_tokens",
        );
    });
    test("opens PAT registration in a separate tab", async (t) => {
        const h = await ready(t, { disconnected: true });
        assert.equal(
            h.document.querySelector<HTMLAnchorElement>(
                'a[href="https://app.contentful.com/account/profile/cma_tokens"]',
            )!.target,
            "_blank",
        );
    });
    test("prevents the PAT registration tab from accessing its opener", async (t) => {
        const h = await ready(t, { disconnected: true });
        assert.equal(
            h.document
                .querySelector<HTMLAnchorElement>('a[href="https://app.contentful.com/account/profile/cma_tokens"]')!
                .rel.includes("noopener"),
            true,
        );
    });
});

describe("Guided setup dependent selection", () => {
    test("displays a Delivery key label after selecting a space", async (t) => {
        const h = await ready(t);
        await change(h, "#cf-setup-space", "space");
        await tick();
        assert.equal(
            h.document.querySelector<HTMLSelectElement>("#cf-setup-key")!.options[1].textContent,
            "Delivery <name>",
        );
    });
    test("groups enabled alias and environment choices", async (t) => {
        const h = await selected(t);
        assert.deepEqual(
            Array.from(
                h.document.querySelectorAll<HTMLOptGroupElement>("#cf-setup-environment optgroup"),
                (g) => g.label,
            ),
            ["Aliases", "Environments"],
        );
    });
    for (const [selector, property, expected] of [
        ["Aliases", "value", "master"],
        ["Aliases", "textContent", "master"],
        ["Environments", "value", "release"],
    ] as const) {
        test(`preserves ${selector} choice ${property}`, async (t) => {
            const h = await selected(t);
            assert.equal(
                h.document.querySelector<HTMLOptionElement>(
                    `#cf-setup-environment optgroup[label="${selector}"] option`,
                )![property],
                expected,
            );
        });
    }
    test("enables saving after selecting a granted environment", async (t) => {
        const h = await selected(t);
        assert.equal(control(h, "[data-setup-save]").disabled, false);
    });
    {
        const label = "master";
        async function granted(t: TestContext) {
            const h = await ready(t, {
                keys: [
                    {
                        id: "key",
                        spaceId: "space",
                        label: "Key",
                        environments: ["master"],
                    },
                ],
            });
            await change(h, "#cf-setup-space", "space");
            await tick();
            return h;
        }
        test(`${label} grant leaves environments disabled until a key is selected`, async (t) => {
            const h = await granted(t);
            assert.equal(control(h, "#cf-setup-environment").disabled, true);
        });
        test(`${label} key selection does not issue another provider request`, async (t) => {
            const h = await granted(t);
            const before = h.calls.length;
            await change(h, "#cf-setup-key", "key");
            assert.equal(h.calls.length, before);
        });
        test(`${label} key exposes only exact environment grants`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.deepEqual(
                Array.from(
                    h.document.querySelector<HTMLSelectElement>("#cf-setup-environment")!.options,
                    (o) => o.value,
                ),
                ["", "master"],
            );
        });
        test(`${label} key keeps Save disabled until a valid environment is selected`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.equal(control(h, "[data-setup-save]").disabled, true);
        });
        test(`${label} key enables environments only when it has grants`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.equal(control(h, "#cf-setup-environment").disabled, false);
        });

        test(`${label} grant uses the correct option group`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.equal(
                h.document.querySelector<HTMLOptGroupElement>("#cf-setup-environment optgroup")!.label,
                "Aliases",
            );
        });
        test(`${label} grant enables saving when selected`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            await change(h, "#cf-setup-environment", "master");
            assert.equal(control(h, "[data-setup-save]").disabled, false);
        });
    }
    {
        const label = "release";
        async function granted(t: TestContext) {
            const h = await ready(t, {
                keys: [
                    {
                        id: "key",
                        spaceId: "space",
                        label: "Key",
                        environments: ["release"],
                    },
                ],
            });
            await change(h, "#cf-setup-space", "space");
            await tick();
            return h;
        }
        test(`${label} grant leaves environments disabled until a key is selected`, async (t) => {
            const h = await granted(t);
            assert.equal(control(h, "#cf-setup-environment").disabled, true);
        });
        test(`${label} key selection does not issue another provider request`, async (t) => {
            const h = await granted(t);
            const before = h.calls.length;
            await change(h, "#cf-setup-key", "key");
            assert.equal(h.calls.length, before);
        });
        test(`${label} key exposes only exact environment grants`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.deepEqual(
                Array.from(
                    h.document.querySelector<HTMLSelectElement>("#cf-setup-environment")!.options,
                    (o) => o.value,
                ),
                ["", "release"],
            );
        });
        test(`${label} key keeps Save disabled until a valid environment is selected`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.equal(control(h, "[data-setup-save]").disabled, true);
        });
        test(`${label} key enables environments only when it has grants`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.equal(control(h, "#cf-setup-environment").disabled, false);
        });

        test(`${label} grant uses the correct option group`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.equal(
                h.document.querySelector<HTMLOptGroupElement>("#cf-setup-environment optgroup")!.label,
                "Environments",
            );
        });
        test(`${label} grant enables saving when selected`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            await change(h, "#cf-setup-environment", "release");
            assert.equal(control(h, "[data-setup-save]").disabled, false);
        });
    }
    {
        const label = "none";
        async function granted(t: TestContext) {
            const h = await ready(t, {
                keys: [
                    {
                        id: "key",
                        spaceId: "space",
                        label: "Key",
                        environments: [],
                    },
                ],
            });
            await change(h, "#cf-setup-space", "space");
            await tick();
            return h;
        }
        test(`${label} grant leaves environments disabled until a key is selected`, async (t) => {
            const h = await granted(t);
            assert.equal(control(h, "#cf-setup-environment").disabled, true);
        });
        test(`${label} key selection does not issue another provider request`, async (t) => {
            const h = await granted(t);
            const before = h.calls.length;
            await change(h, "#cf-setup-key", "key");
            assert.equal(h.calls.length, before);
        });
        test(`${label} key exposes only exact environment grants`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.deepEqual(
                Array.from(
                    h.document.querySelector<HTMLSelectElement>("#cf-setup-environment")!.options,
                    (o) => o.value,
                ),
                [""],
            );
        });
        test(`${label} key keeps Save disabled until a valid environment is selected`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.equal(control(h, "[data-setup-save]").disabled, true);
        });
        test(`${label} key enables environments only when it has grants`, async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.equal(control(h, "#cf-setup-environment").disabled, true);
        });

        test("an ungranted key explains why no environment can be selected", async (t) => {
            const h = await granted(t);
            await change(h, "#cf-setup-key", "key");
            assert.match(text(h)!, /No enabled environments/);
        });
    }
    async function changedKey(t: TestContext) {
        const h = await selected(t);
        await change(h, "#cf-setup-key", "other-key");
        return h;
    }
    test("changing the key clears the previous environment selection", async (t) => {
        assert.equal(control(await changedKey(t), "#cf-setup-environment").value, "");
    });
    test("changing the key replaces its downstream environment choices", async (t) => {
        const h = await changedKey(t);
        assert.deepEqual(
            Array.from(h.document.querySelector<HTMLSelectElement>("#cf-setup-environment")!.options, (o) => o.value),
            ["", "blocked"],
        );
    });
    test("changing the key disables saving until an environment is selected", async (t) => {
        assert.equal(control(await changedKey(t), "[data-setup-save]").disabled, true);
    });
    for (const selector of ["#cf-setup-key", "#cf-setup-environment"]) {
        test(`changing space immediately disables ${selector}`, async (t) => {
            const h = await selected(t);
            await change(h, "#cf-setup-space", "other");
            assert.equal(control(h, selector).disabled, true);
        });
    }
    test("changing space clears the selected key", async (t) => {
        const h = await selected(t);
        await change(h, "#cf-setup-space", "other");
        assert.equal(control(h, "#cf-setup-key").value, "");
    });
    test("changing space reloads that space's key choices", async (t) => {
        const h = await selected(t);
        await change(h, "#cf-setup-space", "other");
        await tick();
        assert.equal(
            h.document.querySelector<HTMLSelectElement>("#cf-setup-key")!.options[1].textContent,
            "Delivery <name>",
        );
    });
    for (const [field, expected] of [
        ["spaceId", "other"],
        ["keyId", "key"],
        ["environment", "release"],
    ]) {
        test(`save sends the changed ${field}`, async (t) => {
            const h = await selected(t);
            await change(h, "#cf-setup-space", "other");
            await tick();
            await change(h, "#cf-setup-key", "key");
            await change(h, "#cf-setup-environment", "release");
            await click(h, "[data-setup-save]");
            await tick();
            assert.equal(h.calls.find((c) => c.params.action === "save")!.params[field], expected);
        });
    }
});

describe("Guided setup safe save feedback", () => {
    const checks: Check[] = [
        {
            name: "reveals the export after a successful save",
            actual: (h) => element(h, "[data-setup-export]").hidden,
            expected: false,
        },
        {
            name: "reports a completed save",
            actual: (h) => text(h, "[data-setup-completed]")!.trim(),
            expected: "Completed",
        },
        {
            name: "shows the success icon after saving",
            actual: (h) => element(h, "[data-setup-completed] svg") !== null,
            expected: true,
        },
        {
            name: "marks the saved result as successful",
            actual: (h) => element(h, "[data-setup-completed]").classList.contains("cf-status--good"),
            expected: true,
        },
        {
            name: "reveals the two required next steps",
            actual: (h) => element(h, "[data-setup-next-steps]").hidden,
            expected: false,
        },
        {
            name: "shows the server-provided environment assignment",
            actual: (h) => text(h, "#cf-setup-snippet"),
            expected: 'CONTENTFUL_CDA_TOKEN="delivery-secret"\nCONTENTFUL_PREVIEW_TOKEN="preview-secret"',
        },
        {
            name: "labels the export copy control accessibly",
            actual: (h) => element(h, "[data-setup-copy]").getAttribute("aria-label"),
            expected: "Copy environment variables",
        },
        {
            name: "keeps the copy control inside the code box",
            actual: (h) => element(h, "[data-setup-copy]").parentElement!.classList.contains("cf-code-block"),
            expected: true,
        },
        {
            name: "uses a heading for the export label",
            actual: (h) => element(h, "#cf-export-label").tagName,
            expected: "H3",
        },
    ];
    for (const row of checks) {
        test(row.name, async (t) => {
            const h = await saved(t);
            assert.deepEqual(row.actual(h), row.expected);
        });
    }
    for (const [code, expired, expectedEnvironment, messageKey, messageSelector] of [
        ["setup_expired", true, "", "setup.expired", "[data-setup-status]"],
        ["management_unauthorized", true, "", "setup.managementUnauthorized", "[data-setup-pat-error]"],
        ["contentful_busy", false, "master", "setup.contentfulBusy", "[data-setup-status]"],
        ["key_unavailable", false, "master", "setup.keyUnavailable", "[data-setup-status]"],
        ["save_failed", false, "master", "setup.saveFailed", "[data-setup-status]"],
    ] as const) {
        test(`${code} returns to Connect only when authorization expired`, async (t) => {
            const h = await failedSave(t, code);
            assert.equal(element(h, "[data-setup-connect]").hidden, !expired);
        });
        test(`${code} hides choices only when authorization expired`, async (t) => {
            const h = await failedSave(t, code);
            assert.equal(element(h, "[data-setup-choices]").hidden, expired);
        });
        test(`${code} removes Save only when authorization expired`, async (t) => {
            const h = await failedSave(t, code);
            assert.equal(h.document.querySelector("[data-setup-save]") === null, expired);
        });
        test(`${code} clears environment only when authorization expired`, async (t) => {
            const h = await failedSave(t, code);
            assert.equal(control(h, "#cf-setup-environment").value, expectedEnvironment);
        });
        test(`${code} displays fixed localized guidance`, async (t) => {
            const h = await failedSave(t, code);
            assert.equal(text(h, messageSelector), model().messages[messageKey]);
        });
        test(`${code} does not display raw upstream text`, async (t) => {
            const h = await failedSave(t, code);
            assert.doesNotMatch(h.document.body.textContent!, /unsafe upstream/);
        });
        test(`${code} does not reveal credentials on failure`, async (t) => {
            const h = await failedSave(t, code);
            assert.equal(element(h, "[data-setup-export]").hidden, true);
        });
    }

    test(`delivery_not_enabled displays only trusted recovery guidance`, async (t) => {
        const h = await failedSave(t, "delivery_not_enabled");
        assert.match(text(h)!, /Contentful Settings > API keys/);
    });
    test(`delivery_not_enabled retains the selected environment for retry`, async (t) => {
        const h = await failedSave(t, "delivery_not_enabled");
        assert.equal(control(h, "#cf-setup-environment").value, "master");
    });
    test(`delivery_not_enabled leaves retryable Save enabled`, async (t) => {
        const h = await failedSave(t, "delivery_not_enabled");
        assert.equal(control(h, "[data-setup-save]").disabled, false);
    });
    test(`delivery_not_enabled never echoes upstream error text`, async (t) => {
        const h = await failedSave(t, "delivery_not_enabled");
        assert.doesNotMatch(text(h)!, /unsafe upstream/);
    });
    test(`delivery_not_enabled never reveals credentials after failure`, async (t) => {
        const h = await failedSave(t, "delivery_not_enabled");
        assert.equal(element(h, "[data-setup-export]").hidden, true);
    });

    test(`constructor displays only trusted recovery guidance`, async (t) => {
        const h = await failedSave(t, "constructor");
        assert.match(text(h)!, /setup request could not be completed/);
    });
    test(`constructor retains the selected environment for retry`, async (t) => {
        const h = await failedSave(t, "constructor");
        assert.equal(control(h, "#cf-setup-environment").value, "master");
    });
    test(`constructor leaves retryable Save enabled`, async (t) => {
        const h = await failedSave(t, "constructor");
        assert.equal(control(h, "[data-setup-save]").disabled, false);
    });
    test(`constructor never echoes upstream error text`, async (t) => {
        const h = await failedSave(t, "constructor");
        assert.doesNotMatch(text(h)!, /unsafe upstream/);
    });
    test(`constructor never reveals credentials after failure`, async (t) => {
        const h = await failedSave(t, "constructor");
        assert.equal(element(h, "[data-setup-export]").hidden, true);
    });
});

describe("Guided setup clipboard and export lifecycle", () => {
    const exported = 'CONTENTFUL_CDA_TOKEN="delivery-secret"\nCONTENTFUL_PREVIEW_TOKEN="preview-secret"';
    async function copy(t: TestContext, reject = false) {
        const h = await selected(t);
        h.setExport({ snippet: exported });
        await click(h, "[data-setup-save]");
        await tick();
        let copied = "";
        Object.defineProperty(h.dom.window.navigator, "clipboard", {
            value: {
                writeText: async (value: string) => {
                    copied = value;
                    if (reject) {
                        throw new Error("Clipboard denied");
                    }
                },
            },
        });
        await click(h, "[data-setup-copy]");
        await tick();
        return { ...h, copied };
    }
    test("copies the exact server-provided export", async (t) => {
        assert.equal((await copy(t)).copied, exported);
    });
    test("shows clipboard success copy notification", async (t) => {
        assert.equal(text(await copy(t), "[data-export-copy-status]"), "Copied!");
    });
    test("reveals clipboard copy notification", async (t) => {
        assert.equal(element(await copy(t), "[data-export-copy-status]").hidden, false);
    });
    test("opens a native copy-notification popover", async (t) => {
        assert.equal(
            (await copy(t)).popovers.some((c) => c.method === "show" && c.id === "cf-export-copy-status"),
            true,
        );
    });
    test("focuses the code when automatic copying fails", async (t) => {
        assert.equal((await copy(t, true)).document.activeElement!.id, "cf-setup-snippet");
    });
    test("selects the exact code when automatic copying fails", async (t) => {
        assert.equal((await copy(t, true)).dom.window.getSelection()!.toString(), exported);
    });
    test("uses a longer copy notification timeout for manual-copy recovery", async (t) => {
        assert.equal(Array.from((await copy(t, true)).timers.values()).at(-1)!.delay, 8000);
    });
    test("clears the exported credentials on departure", async (t) => {
        const h = await saved(t);
        h.dom.window.dispatchEvent(new h.dom.window.Event("pagehide"));
        await h.update();
        assert.equal(text(h, "#cf-setup-snippet"), "");
    });
    test("declares the copy notification as an automatic popover", async (t) => {
        assert.equal(element(await copy(t), "[data-export-copy-status]").getAttribute("popover"), "auto");
    });
    test("anchors the native notification to its Copy button", async (t) => {
        const h = await copy(t);
        assert.equal(h.popovers.find((event) => event.method === "show")!.source, element(h, "[data-setup-copy]"));
    });
    test("schedules automatic copy notification dismissal after three seconds", async (t) => {
        assert.equal(Array.from((await copy(t)).timers.values()).at(-1)!.delay, 3000);
    });
    test("removes the native notification when its controlled timeout completes", async (t) => {
        const h = await copy(t);
        h.runTimers();
        await h.update();
        assert.equal(h.document.querySelector("[data-export-copy-status]"), null);
    });
    for (const name of ["scroll", "resize"]) {
        test(`retains the copy notification on ${name}`, async (t) => {
            const h = await copy(t);
            h.dom.window.dispatchEvent(new h.dom.window.Event(name));
            await h.update();
            assert.notEqual(h.document.querySelector("[data-export-copy-status]"), null);
        });
    }
    test("overlapping copy completions do not open duplicate notifications", async (t) => {
        const h = await copy(t);
        element(h, "[data-setup-copy]").click();
        element(h, "[data-setup-copy]").click();
        await tick();
        assert.equal(h.popovers.filter((event) => event.method === "show").length, 2);
    });
    test("repeated copying replaces the previous dismissal timer", async (t) => {
        const h = await copy(t);
        await click(h, "[data-setup-copy]");
        await tick();
        assert.equal(h.timers.size, 1);
    });
});

describe("Guided setup manual-form refresh integration", () => {
    test("preserves the manual form node after saving", async (t) => {
        const h = await manualSave(t);
        assert.equal(h.document.querySelector("form"), h.original);
    });
    test("refreshes persisted connection values", async (t) => {
        const h = await manualSave(t);
        assert.equal(control(h, '[name="contentfulSpaceId"]').value, "saved-space");
    });
    test("retains pending storefront values across refresh", async (t) => {
        const h = await manualSave(t);
        assert.equal(control(h, '[name="contentfulReferenceDepth"]').value, "7");
    });
    test("retains disclosure expansion across refresh", async (t) => {
        const h = await manualSave(t);
        assert.equal((element(h, "#RenderingHeading").parentElement! as HTMLDetailsElement).open, true);
    });
    test("enables the fresh manual form after saving", async (t) => {
        const h = await manualSave(t);
        assert.equal(control(h, "#contentfulSpaceId").disabled, false);
    });
    test("preserves the BM head markup", async (t) => {
        const h = await manualSave(t);
        assert.equal(h.document.head.innerHTML, h.head);
    });
    test("preserves the actual BM head nodes", async (t) => {
        const h = await manualSave(t);
        assert.deepEqual(Array.from(h.document.head.childNodes), h.headNodes);
    });
    test("preserves the BM document theme", async (t) => {
        const h = await manualSave(t);
        assert.equal(h.document.documentElement.className, "bm-theme");
    });
    test("preserves the BM body theme", async (t) => {
        const h = await manualSave(t);
        assert.equal(h.document.body.className, "bm-cosmos");
    });
    test("keeps BM navigation connected", async (t) => {
        const h = await manualSave(t);
        assert.equal(h.header.isConnected, true);
    });
    test("does not rewrite BM navigation text", async (t) => {
        const h = await manualSave(t);
        assert.equal(h.header.textContent, "BM navigation");
    });
    test("refreshes from the same-origin JSON model endpoint", async (t) => {
        const h = await manualSave(t);
        assert.equal(h.calls.find((c) => c.options.method !== "POST")!.url, "https://bm.example/configuration-data");
    });
    test("marks the JSON model refresh as XHR", async (t) => {
        const h = await manualSave(t);
        assert.equal(
            new Headers(h.calls.find((c) => c.options.method !== "POST")!.options.headers).get("X-Requested-With"),
            "XMLHttpRequest",
        );
    });
    test("refreshes once after a successful save", async (t) => {
        const h = await manualSave(t);
        assert.equal(h.calls.filter((c) => c.options.method !== "POST").length, 1);
    });
    for (const field of ["credentials", "cache", "redirect"] as const) {
        test(`all browser setup requests use safe ${field}`, async (t) => {
            const h = await manualSave(t);
            assert.equal(
                h.calls.every(
                    (c) =>
                        c.options[field] ===
                        {
                            credentials: "same-origin",
                            cache: "no-store",
                            redirect: "error",
                        }[field],
                ),
                true,
            );
        });
    }
    test("all POST setup requests carry the current CSRF token", async (t) => {
        const h = await manualSave(t);
        assert.equal(
            h.calls.filter((c) => c.options.method === "POST").every((c) => c.params.csrf_token === "csrf-value"),
            true,
        );
    });
    async function failed(t: TestContext) {
        const h = await ready(t);
        h.failRefresh();
        await select(h);
        await click(h, "[data-setup-save]");
        await tick();
        return h;
    }
    test("retains the credential export after a failed form refresh", async (t) => {
        assert.equal(element(await failed(t), "[data-setup-export]").hidden, false);
    });
    test("leaves the stale form disabled after a failed refresh", async (t) => {
        assert.equal(control(await failed(t), 'form button[type="submit"]').disabled, true);
    });
    test("retains the successful-save handoff when refresh fails", async (t) => {
        assert.equal(element(await failed(t), "[data-setup-next-steps]").hidden, false);
    });
    test("does not mark a refresh failure as complete success", async (t) => {
        assert.equal(element(await failed(t), "[data-setup-status]").classList.contains("cf-status--good"), false);
    });
    test("explains that persistence succeeded when form refresh failed", async (t) => {
        assert.match(text(await failed(t))!, /connection was saved/);
    });
    test("explains reload recovery after form refresh failed", async (t) => {
        assert.match(text(await failed(t))!, /reloading the page/);
    });
    test("does not repeat persistence after a form refresh failure", async (t) => {
        const h = await failed(t);
        assert.equal(h.calls.filter((c) => c.params.action === "save").length, 1);
    });
    for (const endpoint of ["https://other.example/form", "blob:https://bm.example/form"]) {
        async function foreign(t: TestContext) {
            return manualSave(t, {
                beforeStart: (document) => {
                    document.querySelector<HTMLElement>("contentful-configuration")!.dataset.configurationUrl =
                        endpoint;
                },
            });
        }
        test(`preserves saved credentials when rejecting refresh endpoint ${endpoint}`, async (t) => {
            assert.match(text(await foreign(t), "#cf-setup-snippet")!, /CONTENTFUL_CDA_TOKEN/);
        });
        test(`does not request rejected refresh endpoint ${endpoint}`, async (t) => {
            assert.equal(
                (await foreign(t)).calls.some((c) => c.url === endpoint),
                false,
            );
        });
    }
});

describe("Guided setup empty and failed discovery", () => {
    async function emptyKeys(t: TestContext) {
        const h = await ready(t, { keys: [] });
        await change(h, "#cf-setup-space", "space");
        await tick();
        return h;
    }
    test("explains recovery from an empty key list", async (t) => {
        assert.match(text(await emptyKeys(t))!, /No API keys/);
    });
    for (const selector of ["#cf-setup-key", "#cf-setup-environment", "[data-setup-save]"]) {
        test(`an empty key list disables ${selector}`, async (t) => {
            assert.equal(control(await emptyKeys(t), selector).disabled, true);
        });
    }
    test("explains an empty space list", async (t) => {
        assert.match(text(await ready(t, { spaces: [] }))!, /No spaces are available/);
    });
    test("disables an empty space selector", async (t) => {
        assert.equal(control(await ready(t, { spaces: [] }), "#cf-setup-space").disabled, true);
    });
    for (const [failure, code, messageKey] of [
        [{ action: "options", code: "options_denied" }, "options_denied", "setup.optionsDenied"],
        [{ action: "options", code: "space_unavailable" }, "space_unavailable", "setup.spaceUnavailable"],
        [{ action: "options", status: 403, contentType: "text/html" }, "request_denied", "setup.requestDenied"],
    ] as const) {
        async function failed(t: TestContext) {
            const h = await ready(t, { failure });
            await change(h, "#cf-setup-space", "space");
            await tick();
            return h;
        }
        test(`${code} discovery displays fixed guidance`, async (t) => {
            const h = await failed(t);
            assert.equal(text(h), model().messages[messageKey]);
        });
        for (const selector of ["#cf-setup-key", "#cf-setup-environment", "[data-setup-save]"]) {
            test(`${code} discovery disables ${selector}`, async (t) => {
                assert.equal(control(await failed(t), selector).disabled, true);
            });
        }
        test(`${code} discovery leaves space selection available for recovery`, async (t) => {
            assert.equal(control(await failed(t), "#cf-setup-space").disabled, false);
        });
    }
});

describe("Guided setup PAT submission and privacy", () => {
    test("enables Connect after entering a PAT", async (t) => {
        const h = await ready(t, { disconnected: true });
        const pat = control(h, "[data-setup-pat]");
        pat.value = "new-pat";
        pat.dispatchEvent(new h.dom.window.Event("input"));
        await h.update();
        assert.equal(control(h, "[data-setup-connect-button]").disabled, false);
    });
    test("clears the PAT before the connection promise settles", async (t) => {
        const h = await ready(t, { disconnected: true });
        const pat = control(h, "[data-setup-pat]");
        pat.value = "new-pat";
        pat.dispatchEvent(new h.dom.window.Event("input"));
        await h.update();
        element(h, "[data-setup-connect-button]").click();
        assert.equal(pat.value, "");
    });
    for (const [field, expected] of [
        ["personalAccessToken", "browser-pat-secret"],
        ["region", "us"],
        ["csrf_token", "csrf-value"],
    ]) {
        test(`submits the PAT connection's ${field}`, async (t) => {
            const h = await connectedByPat(t);
            assert.equal(h.calls.find((c) => c.params.action === "connect")!.params[field], expected);
        });
    }
    test("submits PAT connections as POST", async (t) => {
        const h = await connectedByPat(t);
        assert.equal(h.calls.find((c) => c.params.action === "connect")!.options.method, "POST");
    });
    test("never places the PAT in request URLs", async (t) => {
        assert.equal(
            (await connectedByPat(t)).calls.some((c) => c.url.includes("browser-pat-secret")),
            false,
        );
    });
    test("never redisplays the submitted PAT in markup", async (t) => {
        assert.equal((await connectedByPat(t)).document.body.innerHTML.includes("browser-pat-secret"), false);
    });
    for (const storage of ["localStorage", "sessionStorage"] as const) {
        test(`does not retain the PAT in ${storage}`, async (t) => {
            assert.equal((await connectedByPat(t)).dom.window[storage].length, 0);
        });
    }
    test("resumes space discovery after connecting", async (t) => {
        assert.equal((await connectedByPat(t)).calls.filter((c) => c.params.action === "resume").length >= 2, true);
    });
    test("clears status after successful connection", async (t) => {
        assert.equal(text(await connectedByPat(t)), "");
    });
    test("reveals discovery controls after connecting", async (t) => {
        assert.equal(element(await connectedByPat(t), "[data-setup-choices]").hidden, false);
    });
    test("populates spaces after connecting", async (t) => {
        assert.equal(
            (await connectedByPat(t)).document.querySelector<HTMLSelectElement>("#cf-setup-space")!.options.length,
            3,
        );
    });
    async function rejected(t: TestContext) {
        const h = await ready(t, {
            disconnected: true,
            failure: { action: "connect", code: "credential_invalid" },
        });
        const input = control(h, "[data-setup-pat]");
        input.value = "rejected-pat-secret";
        input.dispatchEvent(new h.dom.window.Event("input"));
        await h.update();
        await click(h, "[data-setup-connect-button]");
        await tick();
        return h;
    }
    test("does not redisplay a rejected PAT in its input", async (t) => {
        assert.equal(control(await rejected(t), "[data-setup-pat]").value, "");
    });
    test("never displays raw PAT rejection text", async (t) => {
        assert.doesNotMatch((await rejected(t)).document.body.textContent!, /unsafe upstream/);
    });
    test("never restores a rejected PAT in markup", async (t) => {
        assert.equal((await rejected(t)).document.body.innerHTML.includes("rejected-pat-secret"), false);
    });
    async function departed(t: TestContext) {
        const h = await ready(t, { disconnected: true });
        const pat = control(h, "[data-setup-pat]");
        pat.value = "pending-departure-secret";
        pat.dispatchEvent(new h.dom.window.Event("input"));
        await h.update();
        h.dom.window.dispatchEvent(new h.dom.window.Event("pagehide"));
        await h.update();
        return h;
    }
    test("departure clears an unsubmitted PAT", async (t) => {
        assert.equal(control(await departed(t), "[data-setup-pat]").value, "");
    });
    test("departure does not submit an unsubmitted PAT", async (t) => {
        assert.equal(
            (await departed(t)).calls.some((c) => c.params.personalAccessToken === "pending-departure-secret"),
            false,
        );
    });
    test("Enter does not submit an empty PAT", async (t) => {
        const h = await ready(t, { disconnected: true });
        control(h, "[data-setup-pat]").dispatchEvent(new h.dom.window.KeyboardEvent("keydown", { key: "Enter" }));
        await h.update();
        assert.equal(
            h.calls.some((c) => c.params.action === "connect"),
            false,
        );
    });
    test("non-Enter keys do not submit an entered PAT", async (t) => {
        const h = await ready(t, { disconnected: true });
        const pat = control(h, "[data-setup-pat]");
        pat.value = "private-pat";
        pat.dispatchEvent(new h.dom.window.Event("input"));
        await h.update();
        pat.dispatchEvent(new h.dom.window.KeyboardEvent("keydown", { key: "a" }));
        await h.update();
        assert.equal(
            h.calls.some((c) => c.params.action === "connect"),
            false,
        );
    });
    test("Enter submits a PAT once when Connect is enabled", async (t) => {
        const h = await ready(t, { disconnected: true });
        const pat = control(h, "[data-setup-pat]");
        pat.value = "private-pat";
        pat.dispatchEvent(new h.dom.window.Event("input"));
        await h.update();
        pat.dispatchEvent(
            new h.dom.window.KeyboardEvent("keydown", {
                key: "Enter",
                cancelable: true,
            }),
        );
        await h.update();
        await tick();
        assert.equal(h.calls.filter((c) => c.params.action === "connect").length, 1);
    });
    test("Enter submission clears the PAT input", async (t) => {
        const h = await ready(t, { disconnected: true });
        const pat = control(h, "[data-setup-pat]");
        pat.value = "private-pat";
        pat.dispatchEvent(new h.dom.window.Event("input"));
        await h.update();
        pat.dispatchEvent(
            new h.dom.window.KeyboardEvent("keydown", {
                key: "Enter",
                cancelable: true,
            }),
        );
        await h.update();
        await tick();
        assert.equal(pat.value, "");
    });
});

describe("Guided setup asynchronous and endpoint guards", () => {
    test("is inert without its root", async (t) => {
        const h = await ready(t, {
            beforeStart: (document) => document.querySelector("contentful-configuration")!.remove(),
        });
        assert.deepEqual(h.calls, []);
    });
    for (const [documentUrl, endpoint] of [
        ["https://bm.example/configuration", "https://other.example/setup"],
        ["http://bm.example/configuration", "http://bm.example/setup"],
    ]) {
        function invalid() {
            return {
                documentUrl,
                beforeStart: (document: Document) => {
                    document.querySelector<HTMLElement>("contentful-configuration")!.dataset.endpoint = endpoint;
                },
            };
        }
        test(`does not send requests to ${endpoint}`, async (t) => {
            assert.deepEqual((await ready(t, invalid())).calls, []);
        });
        test(`reports safe recovery for rejected endpoint ${endpoint}`, async (t) => {
            assert.match(text(await ready(t, invalid()))!, /could not|unable|try again/i);
        });
    }
    test("does not offer Connect while discovery is pending", async (t) => {
        const h = await ready(t, { options: () => new Promise<SetupReply>(() => {}) });
        await change(h, "#cf-setup-space", "space");
        assert.equal(h.document.querySelector("[data-setup-connect-button]"), null);
    });
    async function obsolete(t: TestContext) {
        let resolve: (value: SetupReply) => void = () => {};
        const h = await ready(t, {
            options: () =>
                new Promise((done) => {
                    resolve = done;
                }),
        });
        await change(h, "#cf-setup-space", "space");
        await change(h, "#cf-setup-space", "");
        resolve({
            keys: [{ id: "obsolete", label: "Obsolete" }],
            aliases: [],
            environments: [],
        });
        await tick();
        return h;
    }
    test("discards obsolete discovery after clearing the space", async (t) => {
        assert.equal(text(await obsolete(t), "#cf-setup-key")!.includes("Obsolete"), false);
    });
    test("does not save after clearing the selected space", async (t) => {
        const h = await obsolete(t);
        element(h, "[data-setup-save]").dispatchEvent(new h.dom.window.MouseEvent("click"));
        await h.update();
        await tick();
        assert.equal(
            h.calls.some((c) => c.params.action === "save"),
            false,
        );
    });
    test("Cancel remains usable after obsolete discovery completes", async (t) => {
        const h = await obsolete(t);
        await click(h, "[data-setup-cancel]");
        await tick();
        assert.equal(
            h.calls.some((c) => c.params.action === "cancel"),
            true,
        );
    });
    for (const [status, contentType] of [
        [403, "application/json"],
        [500, "application/json"],
        [500, "text/html"],
    ] as const) {
        test(`uncoded ${status} ${contentType} errors never expose returned provider text`, async (t) => {
            const h = await ready(t, {
                failure: { action: "resume", status, contentType },
            });
            assert.equal(h.document.body.textContent!.includes("unsafe upstream secret"), false);
        });
        test(`uncoded ${status} ${contentType} errors have visible guidance`, async (t) => {
            const h = await ready(t, {
                failure: { action: "resume", status, contentType },
            });
            assert.ok(text(h));
        });
    }
});

test("Cancel is absent before a PAT is provided", async (t) => {
    const h = await ready(t, { disconnected: true });
    assert.equal(h.document.querySelector("[data-setup-cancel]"), null);
});
test("Cancel erases an entered PAT immediately", async (t) => {
    const h = await ready(t, { disconnected: true });
    const pat = control(h, "[data-setup-pat]");
    pat.value = "temporary-pat";
    pat.dispatchEvent(new h.dom.window.Event("input"));
    await h.update();
    element(h, "[data-setup-cancel]").click();
    assert.equal(control(h, "[data-setup-pat]").value, "");
});
test("Cancel does not submit a settings save", async (t) => {
    const h = await selected(t);
    await click(h, "[data-setup-cancel]");
    await tick();
    assert.equal(
        h.calls.some((call) => call.params.action === "save" || call.url.endsWith("/save")),
        false,
    );
});
test("Cancel preserves the existing configuration displayed by the manual form", async (t) => {
    const h = await selected(t);
    await click(h, "[data-setup-cancel]");
    await tick();
    assert.equal(control(h, "#contentfulSpaceId").value, "old-space");
});
test("Guided Setup instructions keep HTML-looking message text literal", async (t) => {
    const initial = model();
    initial.messages["setup.description"] = 'Connect <img src=x onerror="bad"> with {0} to select content.';
    const h = await ready(t, { initial, disconnected: true });
    assert.equal(h.document.querySelector("[data-setup-description] img"), null);
});

test("Save is absent before the PAT is connected", async (t) => {
    const h = await ready(t, { disconnected: true });
    assert.equal(h.document.querySelector("[data-setup-save]"), null);
});
test("Cancel appears while entering a PAT", async (t) => {
    const h = await ready(t, { disconnected: true });
    const pat = control(h, "[data-setup-pat]");
    pat.value = "temporary-pat";
    pat.dispatchEvent(new h.dom.window.Event("input"));
    await h.update();
    assert.equal(h.document.querySelectorAll("[data-setup-cancel]").length, 1);
});
test("Save appears after a successful PAT connection", async (t) => {
    const h = await connectedByPat(t);
    assert.equal(h.document.querySelectorAll("[data-setup-save]").length, 1);
});
for (const action of ["save", "cancel"]) {
    test(`${action} is absent after Guided Setup is saved`, async (t) => {
        const h = await saved(t);
        assert.equal(h.document.querySelector(`[data-setup-${action}]`), null);
    });
}
test("rapid duplicate manual submissions send only one save request", async (t) => {
    let finish!: (value: ReturnType<typeof model>) => void;
    const pending = new Promise<ReturnType<typeof model>>((resolve) => {
        finish = resolve;
    });
    const h = await ready(t, { save: () => pending });
    const form = h.document.querySelector("form")!;
    form.dispatchEvent(new h.dom.window.Event("submit", { cancelable: true }));
    form.dispatchEvent(new h.dom.window.Event("submit", { cancelable: true }));
    finish(model());
    await tick();
    assert.equal(h.calls.filter((call) => call.url.endsWith("/save")).length, 1);
});
test("PAT instructions are removed once Guided Setup is connected", async (t) => {
    const h = await connectedByPat(t);
    assert.equal(h.document.querySelector("[data-setup-description]"), null);
});
test("PAT instructions are absent on the completion screen", async (t) => {
    const h = await saved(t);
    assert.equal(h.document.querySelector("[data-setup-description]"), null);
});

test("selection guidance appears after connecting a PAT", async (t) => {
    const h = await connectedByPat(t);
    assert.equal(
        h.document.querySelector("[data-setup-selection-help]")!.textContent,
        "Select the Contentful space, API key, and environment that provides content for this site.",
    );
});
test("selection guidance is absent before PAT connection", async (t) => {
    const h = await ready(t, { disconnected: true });
    assert.equal(h.document.querySelector("[data-setup-selection-help]"), null);
});
test("selection guidance is absent after saving", async (t) => {
    const h = await saved(t);
    assert.equal(h.document.querySelector("[data-setup-selection-help]"), null);
});
