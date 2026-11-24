import { test } from "node:test";

import assert = require("node:assert/strict");

import {
    localization,
    summary,
    page,
    browser as nativeBrowser,
    response,
    settle,
    deferred,
} from "./helpers/entry-picker.fixture.cjs";

const browser: typeof nativeBrowser = (fetcher, options = {}) => nativeBrowser(fetcher, { ...options, prepared: true });

test("entry browser: hydrates saved entry labels independently of search", async (t) => {
    const failing = false;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved", "Saved title")]));
        }
        return failing ? response({}, 200, "text/html") : response(page([summary("other", "Other title")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    assert.equal((ui.input! as HTMLInputElement).value, "Saved title");
});

test("entry browser: keeps a hydrated selection valid after unrelated search results", async (t) => {
    const failing = false;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved", "Saved title")]));
        }
        return failing ? response({}, 200, "text/html") : response(page([summary("other", "Other title")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("other");
    ui.flushTimers();
    await settle();
    assert.equal(ui.input!.getAttribute("aria-invalid"), "false");
});

test("entry browser: does not commit unrelated search results", async (t) => {
    const failing = false;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved", "Saved title")]));
        }
        return failing ? response({}, 200, "text/html") : response(page([summary("other", "Other title")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("other");
    ui.flushTimers();
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: Escape restores the hydrated saved label", async (t) => {
    const failing = false;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved", "Saved title")]));
        }
        return failing ? response({}, 200, "text/html") : response(page([summary("other", "Other title")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("other");
    ui.flushTimers();
    await settle();
    await ui.key("Escape");
    assert.equal((ui.input! as HTMLInputElement).value, "Saved title");
});

test("entry browser: shows a retryable search failure", async (t) => {
    let failing = false;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved", "Saved title")]));
        }
        return failing ? response({}, 200, "text/html") : response(page([summary("other", "Other title")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("other");
    ui.flushTimers();
    await settle();
    await ui.key("Escape");
    failing = true;
    await ui.open();
    await ui.type("error");
    ui.flushTimers();
    await settle();
    assert.match(ui.status(), /Search unavailable/);
});

test("entry browser: keeps selection valid after a search failure", async (t) => {
    let failing = false;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved", "Saved title")]));
        }
        return failing ? response({}, 200, "text/html") : response(page([summary("other", "Other title")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("other");
    ui.flushTimers();
    await settle();
    await ui.key("Escape");
    failing = true;
    await ui.open();
    await ui.type("error");
    ui.flushTimers();
    await settle();
    assert.equal(ui.input!.getAttribute("aria-invalid"), "false");
});

test("entry browser: blur restores selection after a search failure", async (t) => {
    let failing = false;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved", "Saved title")]));
        }
        return failing ? response({}, 200, "text/html") : response(page([summary("other", "Other title")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("other");
    ui.flushTimers();
    await settle();
    await ui.key("Escape");
    failing = true;
    await ui.open();
    await ui.type("error");
    ui.flushTimers();
    await settle();
    await ui.blur();
    assert.equal((ui.input! as HTMLInputElement).value, "Saved title");
});

test("entry browser: does not emit a value after search failure and blur", async (t) => {
    let failing = false;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved", "Saved title")]));
        }
        return failing ? response({}, 200, "text/html") : response(page([summary("other", "Other title")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await ui.type("other");
    ui.flushTimers();
    await settle();
    await ui.key("Escape");
    failing = true;
    await ui.open();
    await ui.type("error");
    ui.flushTimers();
    await settle();
    await ui.blur();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: aborts the old lookup when the query changes", async (t) => {
    const first = deferred(),
        second = deferred();
    const ui = browser(({ parameters }) => (parameters.q === "first" ? first.promise : second.promise));
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("first");
    ui.flushTimers();
    await settle();
    await ui.type("second");
    ui.flushTimers();
    assert.equal(ui.requests.find(({ parameters }) => parameters.q === "first")!.xhr.aborted, true);
});

test("entry browser: ignores a completed response for an older query", async (t) => {
    const first = deferred(),
        second = deferred();
    const ui = browser(({ parameters }) => (parameters.q === "first" ? first.promise : second.promise));
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("first");
    ui.flushTimers();
    await settle();
    await ui.type("second");
    ui.flushTimers();
    second.resolve!(response(page([summary("second")])));
    await settle();
    first.resolve!(response(page([summary("first")])));
    await settle();
    assert.deepEqual(
        ui.options().map((option) => option.textContent),
        ["second"],
    );
});

test("entry browser: Escape cancels a queued debounce without another lookup", async (t) => {
    const first = deferred(),
        second = deferred();
    const ui = browser(({ parameters }) => (parameters.q === "first" ? first.promise : second.promise));
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("first");
    ui.flushTimers();
    await settle();
    await ui.type("second");
    ui.flushTimers();
    second.resolve!(response(page([summary("second")])));
    await settle();
    first.resolve!(response(page([summary("first")])));
    await settle();
    await ui.type("cancelled");
    await ui.key("Escape");
    ui.flushTimers();
    await settle();
    assert.deepEqual(ui.requests.map(({ parameters }) => parameters.q).filter(Boolean), ["first", "second"]);
});

test("entry browser: does not commit cancelled search responses", async (t) => {
    const first = deferred(),
        second = deferred();
    const ui = browser(({ parameters }) => (parameters.q === "first" ? first.promise : second.promise));
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("first");
    ui.flushTimers();
    await settle();
    await ui.type("second");
    ui.flushTimers();
    second.resolve!(response(page([summary("second")])));
    await settle();
    first.resolve!(response(page([summary("first")])));
    await settle();
    await ui.type("cancelled");
    await ui.key("Escape");
    ui.flushTimers();
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: requests the returned next offset on Load more", async (t) => {
    const ui = browser(({ parameters }) =>
        response(
            parameters.offset === "0"
                ? page([summary("z", "Zebra"), summary("b", "Body", "textPanel")], 2)
                : page([summary("a", "Alpha"), summary("z", "Zebra")]),
        ),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    (ui.options().at(-1)! as HTMLElement).click();
    await ui.update();
    await settle();
    assert.equal(ui.requests.at(-1)!.parameters.offset, "2");
});

test("entry browser: appends unique results in label order across type groups", async (t) => {
    const ui = browser(({ parameters }) =>
        response(
            parameters.offset === "0"
                ? page([summary("z", "Zebra"), summary("b", "Body", "textPanel")], 2)
                : page([summary("a", "Alpha"), summary("z", "Zebra")]),
        ),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    (ui.options().at(-1)! as HTMLElement).click();
    await ui.update();
    await settle();
    assert.deepEqual(
        ui.options().map((option) => option.textContent),
        ["Alpha", "Zebra", "Body"],
    );
});

test("entry browser: Load more preserves the saved value", async (t) => {
    const ui = browser(({ parameters }) =>
        response(
            parameters.offset === "0"
                ? page([summary("z", "Zebra"), summary("b", "Body", "textPanel")], 2)
                : page([summary("a", "Alpha"), summary("z", "Zebra")]),
        ),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    (ui.options().at(-1)! as HTMLElement).click();
    await ui.update();
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: ArrowUp selects the final option after pagination", async (t) => {
    const ui = browser(({ parameters }) =>
        response(
            parameters.offset === "0"
                ? page([summary("z", "Zebra"), summary("b", "Body", "textPanel")], 2)
                : page([summary("a", "Alpha"), summary("z", "Zebra")]),
        ),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    (ui.options().at(-1)! as HTMLElement).click();
    await ui.update();
    await settle();
    await ui.key("ArrowUp");
    assert.equal(ui.options().at(-1)!.getAttribute("aria-selected"), "true");
});

test("entry browser: Enter serializes a keyboard selection as an entryId object", async (t) => {
    const ui = browser(({ parameters }) =>
        response(
            parameters.offset === "0"
                ? page([summary("z", "Zebra"), summary("b", "Body", "textPanel")], 2)
                : page([summary("a", "Alpha"), summary("z", "Zebra")]),
        ),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    (ui.options().at(-1)! as HTMLElement).click();
    await ui.update();
    await settle();
    await ui.key("ArrowUp");
    await ui.key("Enter");
    assert.deepEqual(ui.changes().at(-1)!.payload, { entryId: "b" });
});

test("entry browser: marks a confirmed missing saved entry invalid", async (t) => {
    const pending = deferred();
    const ui = browser(({ parameters }) => (parameters.entryId === "old" ? pending.promise : response(page())));
    t.after(ui.close);
    await ui.ready({ entryId: "old" });
    ui.subscriptions["sfcc:value"]({ entryId: "missing" });
    await ui.update();
    await settle();
    assert.equal(ui.input!.getAttribute("aria-invalid"), "true");
});

test("entry browser: explains that a confirmed saved entry is missing", async (t) => {
    const pending = deferred();
    const ui = browser(({ parameters }) => (parameters.entryId === "old" ? pending.promise : response(page())));
    t.after(ui.close);
    await ui.ready({ entryId: "old" });
    ui.subscriptions["sfcc:value"]({ entryId: "missing" });
    await ui.update();
    await settle();
    assert.match(ui.status(), /saved entry is unavailable/);
});

test("entry browser: ignores hydration for a previous host value", async (t) => {
    const pending = deferred();
    const ui = browser(({ parameters }) => (parameters.entryId === "old" ? pending.promise : response(page())));
    t.after(ui.close);
    await ui.ready({ entryId: "old" });
    ui.subscriptions["sfcc:value"]({ entryId: "missing" });
    await ui.update();
    await settle();
    pending.resolve!(response(page([summary("old", "Old title")])));
    await settle();
    assert.equal((ui.input! as HTMLInputElement).value, "Saved entry: missing");
});

test("entry browser: does not emit a value while handling missing hydration", async (t) => {
    const pending = deferred();
    const ui = browser(({ parameters }) => (parameters.entryId === "old" ? pending.promise : response(page())));
    t.after(ui.close);
    await ui.ready({ entryId: "old" });
    ui.subscriptions["sfcc:value"]({ entryId: "missing" });
    await ui.update();
    await settle();
    pending.resolve!(response(page([summary("old", "Old title")])));
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: keeps a saved entry valid after transient hydration failure", async (t) => {
    const failed = browser(() => {
        throw new Error("Bearer secret");
    });
    t.after(failed.close);
    await failed.ready({ entryId: "saved" });
    await settle();
    assert.equal(failed.input!.getAttribute("aria-invalid"), "false");
});

test("entry browser: explains that failed hydration preserved the selection", async (t) => {
    const failed = browser(() => {
        throw new Error("Bearer secret");
    });
    t.after(failed.close);
    await failed.ready({ entryId: "saved" });
    await settle();
    assert.match(failed.status(), /selection has been preserved/);
});

test("entry browser: never displays raw hydration exceptions", async (t) => {
    const failed = browser(() => {
        throw new Error("Bearer secret");
    });
    t.after(failed.close);
    await failed.ready({ entryId: "saved" });
    await settle();
    assert.equal(failed.status().includes("secret"), false);
});

test("entry browser: disables the combobox for a disabled host", async (t) => {
    const ui = browser(() => response(page([summary("saved")])));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" }, { isDisabled: true });
    await settle();
    await ui.open();
    await ui.key("ArrowDown");
    await ui.key("Enter");
    assert.equal((ui.input! as HTMLInputElement).disabled, true);
});

test("entry browser: blocks keyboard commits for a disabled host", async (t) => {
    const ui = browser(() => response(page([summary("saved")])));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" }, { isDisabled: true });
    await settle();
    await ui.open();
    await ui.key("ArrowDown");
    await ui.key("Enter");
    assert.equal(ui.changes().length, 0);
});

test("entry browser: disables the combobox when endpoint configuration is absent", async (t) => {
    const ui = browser(() => response(page([summary("saved")])));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" }, { isDisabled: true });
    await settle();
    await ui.open();
    await ui.key("ArrowDown");
    await ui.key("Enter");
    await ui.ready({ entryId: "saved" }, { config: {} });
    assert.equal((ui.input! as HTMLInputElement).disabled, true);
});

test("entry browser: keeps the saved ID visible when initialization fails", async (t) => {
    const ui = browser(() => response(page([summary("saved")])));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" }, { isDisabled: true });
    await settle();
    await ui.open();
    await ui.key("ArrowDown");
    await ui.key("Enter");
    await ui.ready({ entryId: "saved" }, { config: {} });
    assert.equal((ui.input! as HTMLInputElement).value, "Saved entry: saved");
});

test("entry browser: explains initialization failure", async (t) => {
    const ui = browser(() => response(page([summary("saved")])));
    t.after(ui.close);
    await ui.ready({ entryId: "saved" }, { isDisabled: true });
    await settle();
    await ui.open();
    await ui.key("ArrowDown");
    await ui.key("Enter");
    await ui.ready({ entryId: "saved" }, { config: {} });
    assert.match(ui.status(), /could not be initialized/);
});

test("entry browser: waits for IME composition before requesting search", async (t) => {
    const pending = deferred();
    const ui = browser(() => pending.promise);
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("composing", true);
    ui.flushTimers();
    assert.deepEqual(ui.requests.map(({ parameters }) => parameters.q).filter(Boolean), []);
});

test("entry browser: searches once after composition commits", async (t) => {
    const pending = deferred();
    const ui = browser(() => pending.promise);
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("composing", true);
    ui.flushTimers();
    await ui.type("committed");
    ui.flushTimers();
    await settle();
    assert.deepEqual(ui.requests.map(({ parameters }) => parameters.q).filter(Boolean), ["committed"]);
});

test("entry browser: aborts an in-flight lookup when the host disables editing", async (t) => {
    const pending = deferred();
    const ui = browser(() => pending.promise);
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("composing", true);
    ui.flushTimers();
    await ui.type("committed");
    ui.flushTimers();
    await settle();
    ui.subscriptions["sfcc:disabled"](true);
    await ui.update();
    assert.equal(ui.requests.find(({ parameters }) => parameters.q === "committed")!.xhr.aborted, true);
});

test("entry browser: reflects host disabling in the combobox", async (t) => {
    const pending = deferred();
    const ui = browser(() => pending.promise);
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("composing", true);
    ui.flushTimers();
    await ui.type("committed");
    ui.flushTimers();
    await settle();
    ui.subscriptions["sfcc:disabled"](true);
    await ui.update();
    pending.resolve!(response(page([summary("late")])));
    await settle();
    assert.equal((ui.input! as HTMLInputElement).disabled, true);
});

test("entry browser: ignores results completed after host disabling", async (t) => {
    const pending = deferred();
    const ui = browser(() => pending.promise);
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("composing", true);
    ui.flushTimers();
    await ui.type("committed");
    ui.flushTimers();
    await settle();
    ui.subscriptions["sfcc:disabled"](true);
    await ui.update();
    pending.resolve!(response(page([summary("late")])));
    await settle();
    assert.equal(ui.options().length, 0);
});

test("entry browser: does not commit results completed after host disabling", async (t) => {
    const pending = deferred();
    const ui = browser(() => pending.promise);
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await ui.type("composing", true);
    ui.flushTimers();
    await ui.type("committed");
    ui.flushTimers();
    await settle();
    ui.subscriptions["sfcc:disabled"](true);
    await ui.update();
    pending.resolve!(response(page([summary("late")])));
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: uses manual popover mode when supported", async (t) => {
    const ui = browser(() => response(page([summary("saved", "Saved title")])), {
        popover: true,
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    const listbox = ui.window.document.getElementById("contentful-options");
    assert.equal(listbox!.getAttribute("popover"), "manual");
});

test("entry browser: opens the native popover on focus", async (t) => {
    const ui = browser(() => response(page([summary("saved", "Saved title")])), {
        popover: true,
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    const listbox = ui.window.document.getElementById("contentful-options");
    assert.equal(listbox!.matches(":popover-open"), true);
});

test("entry browser: sets iframe sizing state while the popover is open", async (t) => {
    const ui = browser(() => response(page([summary("saved", "Saved title")])), {
        popover: true,
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();

    assert.equal(ui.window.document.body.classList.contains("contentful-entry-open"), true);
});

test("entry browser: marks the combobox expanded while the popover is open", async (t) => {
    const ui = browser(() => response(page([summary("saved", "Saved title")])), {
        popover: true,
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();

    assert.equal(ui.input!.getAttribute("aria-expanded"), "true");
});

test("entry browser: Escape closes the native popover", async (t) => {
    const ui = browser(() => response(page([summary("saved", "Saved title")])), {
        popover: true,
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    const listbox = ui.window.document.getElementById("contentful-options");
    await ui.type("cancelled");
    await ui.key("Escape");
    ui.flushTimers();
    await settle();
    assert.equal(listbox!.matches(":popover-open"), false);
});

test("entry browser: Escape clears the iframe sizing state", async (t) => {
    const ui = browser(() => response(page([summary("saved", "Saved title")])), {
        popover: true,
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();

    await ui.type("cancelled");
    await ui.key("Escape");
    ui.flushTimers();
    await settle();
    assert.equal(ui.window.document.body.classList.contains("contentful-entry-open"), false);
});

test("entry browser: Escape restores saved text in popover mode", async (t) => {
    const ui = browser(() => response(page([summary("saved", "Saved title")])), {
        popover: true,
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();

    await ui.type("cancelled");
    await ui.key("Escape");
    ui.flushTimers();
    await settle();
    assert.equal((ui.input! as HTMLInputElement).value, "Saved title");
});

test("entry browser: Escape cancels queued search in popover mode", async (t) => {
    const ui = browser(() => response(page([summary("saved", "Saved title")])), {
        popover: true,
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();

    await ui.type("cancelled");
    await ui.key("Escape");
    ui.flushTimers();
    await settle();
    assert.equal(
        ui.requests.some(({ parameters }) => parameters.q === "cancelled"),
        false,
    );
});

test("entry browser: does not change the saved value when dismissing a popover", async (t) => {
    const ui = browser(() => response(page([summary("saved", "Saved title")])), {
        popover: true,
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();

    await ui.type("cancelled");
    await ui.key("Escape");
    ui.flushTimers();
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: shows the bounded recent list on focus", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    assert.equal(ui.options().length, 100);
});

test("entry browser: explains that the recent list has more entries", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    assert.match(note!.textContent, /More entries are available.*search/);
});

test("entry browser: positions the recent overflow note after all options", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    assert.equal(note, note!.parentElement!.lastElementChild);
});

test("entry browser: does not select the recent overflow note", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    (note! as HTMLElement).click();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: omits Load more for the bounded recent list", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    (note! as HTMLElement).click();
    assert.equal(
        ui.options().some((option) => /Load more/.test(option.textContent)),
        false,
    );
});

test("entry browser: replaces recent choices with text-search results", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    (note! as HTMLElement).click();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    assert.deepEqual(
        ui.options().map((option) => option.textContent),
        ["found"],
    );
});

test("entry browser: removes the recent overflow note during text search", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    (note! as HTMLElement).click();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    assert.equal(ui.window.document.querySelector('[role="note"]'), null);
});

test("entry browser: restores recent choices when search text is cleared", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    (note! as HTMLElement).click();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    await ui.type("");
    ui.flushTimers();
    await settle();
    assert.equal(ui.options().length, 100);
});

test("entry browser: restores recent choices from memory", async (t) => {
    let recentCalls = 0;
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }
        recentCalls++;
        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    (note! as HTMLElement).click();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    await ui.type("");
    ui.flushTimers();
    await settle();
    assert.equal(recentCalls, 1);
});

test("entry browser: reopening retains the editor-local recent cache", async (t) => {
    let recentCalls = 0;
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }
        recentCalls++;
        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    (note! as HTMLElement).click();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    await ui.type("");
    ui.flushTimers();
    await settle();
    await ui.blur();
    await ui.open();
    await settle();
    assert.equal(recentCalls, 1);
});

test("entry browser: reopening recent choices does not emit a value", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    (note! as HTMLElement).click();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    await ui.type("");
    ui.flushTimers();
    await settle();
    await ui.blur();
    await ui.open();
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: Enter selects a recent entry", async (t) => {
    const recent = Array.from({ length: 100 }, (_, index) => summary(`recent${index}`));
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }

        return response({ items: recent, hasMore: true, nextOffset: null });
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const note = ui.window.document.querySelector('[role="note"]');
    (note! as HTMLElement).click();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    await ui.type("");
    ui.flushTimers();
    await settle();
    await ui.blur();
    await ui.open();
    await settle();
    await ui.key("ArrowDown");
    await ui.key("Enter");
    assert.ok(String(ui.changes().at(-1)!.payload!.entryId).startsWith("recent"));
});

test("entry browser: explains a failed recent-list lookup", async (t) => {
    const failed = true;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved")]));
        }
        return failed ? response({}, 502) : response(page([summary("recent")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await settle();
    assert.match(ui.status(), /Search unavailable/);
});

test("entry browser: keeps a hydrated selection valid after recent-list failure", async (t) => {
    const failed = true;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved")]));
        }
        return failed ? response({}, 502) : response(page([summary("recent")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await settle();
    assert.equal(ui.input!.getAttribute("aria-invalid"), "false");
});

test("entry browser: does not clear selection after recent-list failure", async (t) => {
    const failed = true;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved")]));
        }
        return failed ? response({}, 502) : response(page([summary("recent")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: retries recent lookup when reopened after failure", async (t) => {
    let failed = true;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved")]));
        }
        return failed ? response({}, 502) : response(page([summary("recent")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await settle();
    failed = false;
    await ui.blur();
    await ui.open();
    await settle();
    assert.deepEqual(
        ui.options().map((option) => option.textContent),
        ["Clear selection", "recent"],
    );
});

test("entry browser: omits overflow notice for a complete retried recent list", async (t) => {
    let failed = true;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved")]));
        }
        return failed ? response({}, 502) : response(page([summary("recent")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await settle();
    failed = false;
    await ui.blur();
    await ui.open();
    await settle();
    assert.equal(ui.window.document.querySelector('[role="note"]'), null);
});

test("entry browser: successful recent retry does not commit a value", async (t) => {
    let failed = true;
    const ui = browser(({ parameters }) => {
        if (parameters.entryId) {
            return response(page([summary("saved")]));
        }
        return failed ? response({}, 502) : response(page([summary("recent")]));
    });
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    await settle();
    await ui.open();
    await settle();
    failed = false;
    await ui.blur();
    await ui.open();
    await settle();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: ignores late recent results after a query change", async (t) => {
    const pending = deferred();
    let recentCalls = 0;
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }
        return ++recentCalls === 1 ? pending.promise : response(page([summary("fresh")]));
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    pending.resolve!(response(page([summary("stale")])));
    await settle();
    assert.deepEqual(
        ui.options().map((option) => option.textContent),
        ["found"],
    );
});

test("entry browser: does not cache a discarded recent response", async (t) => {
    const pending = deferred();
    let recentCalls = 0;
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }
        return ++recentCalls === 1 ? pending.promise : response(page([summary("fresh")]));
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    pending.resolve!(response(page([summary("stale")])));
    await settle();
    await ui.type("");
    ui.flushTimers();
    await settle();
    assert.deepEqual(
        ui.options().map((option) => option.textContent),
        ["fresh"],
    );
});

test("entry browser: refetches recent choices after discarding stale recent results", async (t) => {
    const pending = deferred();
    let recentCalls = 0;
    const ui = browser(({ parameters }) => {
        if (parameters.q) {
            return response(page([summary("found")]));
        }
        return ++recentCalls === 1 ? pending.promise : response(page([summary("fresh")]));
    });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    await ui.type("summer");
    ui.flushTimers();
    await settle();
    pending.resolve!(response(page([summary("stale")])));
    await settle();
    await ui.type("");
    ui.flushTimers();
    await settle();
    assert.equal(recentCalls, 2);
});

test("entry browser: sorts displayed model names while keeping duplicate-name groups distinct", async (t) => {
    const names = {
        featurePanel: "Alpha",
        sectionPanel: "Zulu",
        customOne: "Same",
        customTwo: "Same",
    };
    const items = [
        summary("banner", "Banner", "sectionPanel"),
        summary("hero"),
        summary("one", "One", "customOne"),
        summary("two", "Two", "customTwo"),
        summary("body", "Body", "textPanel"),
    ];
    const ui = browser(({ parameters }) =>
        response({
            ...page(items),
            contentTypeNames: parameters.q ? { newType: "New Type" } : names,
        }),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const headings = () =>
        [...ui.window.document.querySelectorAll(".contentful-entry-group-label")].map((node) => node.textContent);
    assert.deepEqual(headings(), ["Alpha", "Same", "Same", "textPanel", "Zulu"]);
});

test("entry browser: omits obsolete includeContentTypes parameters on initial lookup", async (t) => {
    const names = {
        featurePanel: "Alpha",
        sectionPanel: "Zulu",
        customOne: "Same",
        customTwo: "Same",
    };
    const items = [
        summary("banner", "Banner", "sectionPanel"),
        summary("hero"),
        summary("one", "One", "customOne"),
        summary("two", "Two", "customTwo"),
        summary("body", "Body", "textPanel"),
    ];
    const ui = browser(({ parameters }) =>
        response({
            ...page(items),
            contentTypeNames: parameters.q ? { newType: "New Type" } : names,
        }),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();

    assert.equal(ui.requests[0].parameters.includeContentTypes, undefined);
});

test("entry browser: omits obsolete includeContentTypes parameters on later lookup", async (t) => {
    const names = {
        featurePanel: "Alpha",
        sectionPanel: "Zulu",
        customOne: "Same",
        customTwo: "Same",
    };
    const items = [
        summary("banner", "Banner", "sectionPanel"),
        summary("hero"),
        summary("one", "One", "customOne"),
        summary("two", "Two", "customTwo"),
        summary("body", "Body", "textPanel"),
    ];
    const ui = browser(({ parameters }) =>
        response({
            ...page(items),
            contentTypeNames: parameters.q ? { newType: "New Type" } : names,
        }),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();

    await ui.type("sale");
    ui.flushTimers();
    await settle();
    assert.equal(ui.requests[1].parameters.includeContentTypes, undefined);
});

test("entry browser: retains cached model names when later responses omit metadata", async (t) => {
    const names = {
        featurePanel: "Alpha",
        sectionPanel: "Zulu",
        customOne: "Same",
        customTwo: "Same",
    };
    const items = [
        summary("banner", "Banner", "sectionPanel"),
        summary("hero"),
        summary("one", "One", "customOne"),
        summary("two", "Two", "customTwo"),
        summary("body", "Body", "textPanel"),
    ];
    const ui = browser(({ parameters }) =>
        response({
            ...page(items),
            contentTypeNames: parameters.q ? { newType: "New Type" } : names,
        }),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const headings = () =>
        [...ui.window.document.querySelectorAll(".contentful-entry-group-label")].map((node) => node.textContent);
    await ui.type("sale");
    ui.flushTimers();
    await settle();
    assert.deepEqual(headings(), ["Alpha", "Same", "Same", "textPanel", "Zulu"]);
});

test("entry browser: selects a model-grouped entry by its entryId", async (t) => {
    const names = {
        featurePanel: "Alpha",
        sectionPanel: "Zulu",
        customOne: "Same",
        customTwo: "Same",
    };
    const items = [
        summary("banner", "Banner", "sectionPanel"),
        summary("hero"),
        summary("one", "One", "customOne"),
        summary("two", "Two", "customTwo"),
        summary("body", "Body", "textPanel"),
    ];
    const ui = browser(({ parameters }) =>
        response({
            ...page(items),
            contentTypeNames: parameters.q ? { newType: "New Type" } : names,
        }),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();

    await ui.type("sale");
    ui.flushTimers();
    await settle();
    (ui.options()[0] as HTMLElement).click();
    await ui.update();
    assert.deepEqual(ui.changes().at(-1)!.payload, { entryId: "hero" });
});

test("entry browser: renders unsafe-looking model names without creating image elements", async (t) => {
    const ui = browser(() =>
        response({
            ...page([summary("hero"), summary("body", "Body", "textPanel")]),
            contentTypeNames: { featurePanel: "<img src=x onerror=alert(1)>" },
        }),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    assert.equal(ui.window.document.querySelector("img"), null);
});

test("entry browser: renders unsafe-looking model names as literal text", async (t) => {
    const ui = browser(() =>
        response({
            ...page([summary("hero"), summary("body", "Body", "textPanel")]),
            contentTypeNames: { featurePanel: "<img src=x onerror=alert(1)>" },
        }),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const headings = [...ui.window.document.querySelectorAll(".contentful-entry-group-label")].map(
        (node) => node.textContent,
    );
    assert.ok(headings.includes("<img src=x onerror=alert(1)>"));
});

test("entry browser: falls back to technical type IDs when names are absent", async (t) => {
    const ui = browser(() =>
        response({
            ...page([summary("hero"), summary("body", "Body", "textPanel")]),
            contentTypeNames: { featurePanel: "<img src=x onerror=alert(1)>" },
        }),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const headings = [...ui.window.document.querySelectorAll(".contentful-entry-group-label")].map(
        (node) => node.textContent,
    );
    assert.ok(headings.includes("textPanel"));
});

test("entry browser: uses received model names on the first search", async (t) => {
    const ui = browser(({ parameters }) =>
        response(
            parameters.q
                ? {
                      ...page([summary("later", "Later", "newType"), summary("hero")]),
                      contentTypeNames: { newType: "New Type" },
                  }
                : {
                      ...page([summary("hero")]),
                      contentTypeNames: { featurePanel: "Original Type" },
                  },
        ),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    assert.deepEqual(
        [...ui.window.document.querySelectorAll(".contentful-entry-group-label")].map((node) => node.textContent),
        ["Original Type"],
    );
});

test("entry browser: merges new model names while retaining previous names", async (t) => {
    const ui = browser(({ parameters }) =>
        response(
            parameters.q
                ? {
                      ...page([summary("later", "Later", "newType"), summary("hero")]),
                      contentTypeNames: { newType: "New Type" },
                  }
                : {
                      ...page([summary("hero")]),
                      contentTypeNames: { featurePanel: "Original Type" },
                  },
        ),
    );
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    await ui.type("sale");
    ui.flushTimers();
    await settle();
    assert.deepEqual(
        [...ui.window.document.querySelectorAll(".contentful-entry-group-label")].map((node) => node.textContent),
        ["New Type", "Original Type"],
    );
});

test("entry browser: localizes the search placeholder", async (t) => {
    const ui = browser(async () => response(page([summary("saved", "Contentful title")])));
    t.after(ui.close);
    await ui.ready(null, {
        config: {
            ...localization.configuration("de_DE", {
                contentfulPicker: {
                    "entry.label": "Contentful-Inhalt",
                    "entry.placeholder": "Inhalt suchen",
                    "entry.recent.one": "Ein aktueller Eintrag ({0})",
                },
            }),
            searchUrl: "https://bm.example/ContentfulPicker-Search",
            sessionUrl: "https://bm.example/ContentfulPicker-Session",
            csrf: { name: "csrf_token" },
        },
    });
    await ui.open();
    await settle();
    assert.equal(ui.input!.placeholder, "Inhalt suchen");
});

test("entry browser: localizes the combobox label", async (t) => {
    const ui = browser(async () => response(page([summary("saved", "Contentful title")])));
    t.after(ui.close);
    await ui.ready(null, {
        config: {
            ...localization.configuration("de_DE", {
                contentfulPicker: {
                    "entry.label": "Contentful-Inhalt",
                    "entry.placeholder": "Inhalt suchen",
                    "entry.recent.one": "Ein aktueller Eintrag ({0})",
                },
            }),
            searchUrl: "https://bm.example/ContentfulPicker-Search",
            sessionUrl: "https://bm.example/ContentfulPicker-Session",
            csrf: { name: "csrf_token" },
        },
    });
    await ui.open();
    await settle();
    assert.equal(ui.window.document.querySelector('label[for="contentful-entry"]')!.textContent, "Contentful-Inhalt");
});

test("entry browser: uses the complete localized recent-count message", async (t) => {
    const ui = browser(async () => response(page([summary("saved", "Contentful title")])));
    t.after(ui.close);
    await ui.ready(null, {
        config: {
            ...localization.configuration("de_DE", {
                contentfulPicker: {
                    "entry.label": "Contentful-Inhalt",
                    "entry.placeholder": "Inhalt suchen",
                    "entry.recent.one": "Ein aktueller Eintrag ({0})",
                },
            }),
            searchUrl: "https://bm.example/ContentfulPicker-Search",
            sessionUrl: "https://bm.example/ContentfulPicker-Session",
            csrf: { name: "csrf_token" },
        },
    });
    await ui.open();
    await settle();
    assert.equal(ui.window.document.getElementById("contentful-status")!.textContent, "Ein aktueller Eintrag (1)");
});

test("entry browser: preserves authored labels when UI localization changes", async (t) => {
    const ui = browser(async () => response(page([summary("saved", "Contentful title")])));
    t.after(ui.close);
    await ui.ready(null, {
        config: {
            ...localization.configuration("de_DE", {
                contentfulPicker: {
                    "entry.label": "Contentful-Inhalt",
                    "entry.placeholder": "Inhalt suchen",
                    "entry.recent.one": "Ein aktueller Eintrag ({0})",
                },
            }),
            searchUrl: "https://bm.example/ContentfulPicker-Search",
            sessionUrl: "https://bm.example/ContentfulPicker-Session",
            csrf: { name: "csrf_token" },
        },
    });
    await ui.open();
    await settle();
    assert.equal(ui.options()[0].textContent, "Contentful title");
});

test("entry browser: keeps duplicate authored labels visible", async (t) => {
    const h = browser(() => response(page([summary("b", "Same"), summary("a", "Same")])));
    t.after(() => h.close());
    await h.ready();
    await h.open();
    await settle();
    await h.key("ArrowUp");
    await h.key("ArrowUp");
    await h.key("ArrowUp");
    assert.equal(h.options()[0].textContent, "Same");
});

test("entry browser: breaks duplicate-label ties by opaque entry ID", async (t) => {
    const h = browser(() => response(page([summary("b", "Same"), summary("a", "Same")])));
    t.after(() => h.close());
    await h.ready();
    await h.open();
    await settle();
    await h.key("ArrowUp");
    await h.key("ArrowUp");
    await h.key("ArrowUp");
    await h.key("Enter");
    assert.equal(h.events.filter((event) => event.type === "sfcc:value").at(-1)!.payload!.entryId, "a");
});

test("entry browser: Tab closes the picker", async (t) => {
    const h = browser(() => response(page([summary("b", "Same"), summary("a", "Same")])));
    t.after(() => h.close());
    await h.ready();
    await h.open();
    await settle();
    await h.key("ArrowUp");
    await h.key("ArrowUp");
    await h.key("ArrowUp");
    await h.key("Enter");
    await h.open();
    await h.key("Tab");
    assert.equal(h.input.getAttribute("aria-expanded"), "false");
});

test("entry browser: ignores already-resolved hydration after host value replacement", async (t) => {
    const pending: ((value: unknown) => void)[] = [];
    const h = browser(() => response(page()), {
        transport: {
            request: () => new Promise((resolve) => pending.push(resolve)),
        },
    });
    t.after(() => h.close());
    await h.ready({ entryId: "old" });
    await h.open();
    h.subscriptions["sfcc:value"]({ entryId: "new" });
    await h.update();
    pending[0](page([summary("old")]));
    pending[1](page([summary("stale-search")]));
    pending[2](page([summary("new")]));
    await settle();
    assert.equal(h.input.value, "new");
});

test("entry browser: ignores already-resolved search after host value replacement", async (t) => {
    const pending: ((value: unknown) => void)[] = [];
    const h = browser(() => response(page()), {
        transport: {
            request: () => new Promise((resolve) => pending.push(resolve)),
        },
    });
    t.after(() => h.close());
    await h.ready({ entryId: "old" });
    await h.open();
    h.subscriptions["sfcc:value"]({ entryId: "new" });
    await h.update();
    pending[0](page([summary("old")]));
    pending[1](page([summary("stale-search")]));
    pending[2](page([summary("new")]));
    await settle();
    assert.equal(h.window.document.body.textContent!.includes("stale-search"), false);
});

test("entry browser: blocks queued option and timer events after host disabling", async (t) => {
    const h = browser(() => response(page([summary("one")])));
    t.after(() => h.close());
    await h.ready();
    await h.open();
    await settle();
    const oldOption = h.options()[0];
    await h.type("query");
    const queued = h.queuedTimers();
    h.subscriptions["sfcc:disabled"](true);
    await h.update();
    oldOption.dispatchEvent(new h.window.MouseEvent("click"));
    queued.forEach((callback) => callback());
    assert.equal(
        h.events.some((event) => event.type === "sfcc:value"),
        false,
    );
});

test("entry browser: blocks queued debounce events after reconfiguration", async (t) => {
    const h = browser(() => response(page([summary("one")])));
    t.after(() => h.close());
    await h.ready();
    await h.open();
    await settle();
    const oldOption = h.options()[0];
    await h.type("query");
    const queued = h.queuedTimers();
    h.subscriptions["sfcc:disabled"](true);
    await h.update();
    oldOption.dispatchEvent(new h.window.MouseEvent("click"));
    queued.forEach((callback) => callback());
    h.subscriptions["sfcc:disabled"](false);
    await h.update();
    await h.type("query");
    const configured = h.queuedTimers();
    await h.ready(null, { config: { error: "Fixed failure" } });
    configured.forEach((callback) => callback());
    assert.equal(h.input.disabled, true);
});

test("entry browser: ignores rejected hydration after host selection is cleared", async (t) => {
    let reject: (error: Error) => void = () => {};
    const h = browser(() => response(page()), {
        transport: {
            request: () =>
                new Promise((_resolve, fail) => {
                    reject = fail;
                }),
        },
    });
    t.after(() => h.close());
    await h.ready({ entryId: "old" });
    const old = reject;
    h.subscriptions["sfcc:value"](null);
    await h.update();
    old(new Error("obsolete failure"));
    await settle();
    assert.equal(h.input.value, "");
});

test("entry browser: omits stale hydration-failure diagnostics", async (t) => {
    let reject: (error: Error) => void = () => {};
    const h = browser(() => response(page()), {
        transport: {
            request: () =>
                new Promise((_resolve, fail) => {
                    reject = fail;
                }),
        },
    });
    t.after(() => h.close());
    await h.ready({ entryId: "old" });
    const old = reject;
    h.subscriptions["sfcc:value"](null);
    await h.update();
    old(new Error("obsolete failure"));
    await settle();
    assert.equal(
        h.logs.some((event) => JSON.stringify(event).includes("selection_check_failed")),
        false,
    );
});

test("entry browser: cancels mousedown default behavior on a result option", async (t) => {
    const h = browser(() => response(page([summary("one")])));
    t.after(() => h.close());
    await h.ready();
    h.input.focus();
    await settle();
    const option = h.options()[0];
    const down = new h.window.MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
    });
    assert.equal(option.dispatchEvent(down), false);
});

test("entry browser: marks result mousedown prevented", async (t) => {
    const h = browser(() => response(page([summary("one")])));
    t.after(() => h.close());
    await h.ready();
    h.input.focus();
    await settle();
    const option = h.options()[0];
    const down = new h.window.MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
    });
    option.dispatchEvent(down);
    assert.equal(down.defaultPrevented, true);
});

test("entry browser: keeps focus on the combobox after result mousedown", async (t) => {
    const h = browser(() => response(page([summary("one")])));
    t.after(() => h.close());
    await h.ready();
    h.input.focus();
    await settle();
    const option = h.options()[0];
    const down = new h.window.MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
    });
    option.dispatchEvent(down);
    assert.equal(h.window.document.activeElement, h.input);
});

test("entry browser: serializes pointer selection as an entryId object", async (t) => {
    const h = browser(() => response(page([summary("one")])));
    t.after(() => h.close());
    await h.ready();
    h.input.focus();
    await settle();
    const option = h.options()[0];
    const down = new h.window.MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
    });
    option.dispatchEvent(down);
    option.dispatchEvent(new h.window.MouseEvent("click", { bubbles: true }));
    assert.equal(h.events.filter((event) => event.type === "sfcc:value").at(-1)!.payload!.entryId, "one");
});

test("entry browser: keeps focus on the combobox after pointer selection", async (t) => {
    const h = browser(() => response(page([summary("one")])));
    t.after(() => h.close());
    await h.ready();
    h.input.focus();
    await settle();
    const option = h.options()[0];
    const down = new h.window.MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
    });
    option.dispatchEvent(down);
    option.dispatchEvent(new h.window.MouseEvent("click", { bubbles: true }));
    assert.equal(h.window.document.activeElement, h.input);
});

test("entry browser: ArrowDown reopens and activates a cached choice after Escape", async (t) => {
    const ui = browser(() => response(page([summary("first")])));
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    await ui.key("Escape");
    await ui.key("ArrowDown");
    await ui.key("Enter");
    assert.deepEqual(ui.changes().at(-1)?.payload, { entryId: "first" });
});

test("entry browser: a removed option cannot commit after the list closes", async (t) => {
    const ui = browser(() => response(page([summary("first")])));
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const option = ui.options()[0] as HTMLElement;
    await ui.key("Escape");
    option.click();
    assert.equal(ui.changes().length, 0);
});

test("entry browser: pagehide cancels a queued search", async (t) => {
    const ui = browser(() => response(page()));
    t.after(ui.close);
    await ui.ready();
    await ui.type("dismissed");
    ui.window.dispatchEvent(new ui.window.Event("pagehide"));
    ui.flushTimers();
    await settle();
    assert.equal(ui.requests.length, 0);
});

test("entry browser: disconnect clears the iframe sizing state", async (t) => {
    const ui = browser(() => response(page()), { popover: true });
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    ui.window.document.querySelector("contentful-entry-editor")!.remove();
    assert.equal(ui.window.document.body.classList.contains("contentful-entry-open"), false);
});

test("entry browser: disconnect ignores late saved-entry hydration", async (t) => {
    const pending = deferred();
    const ui = browser(() => pending.promise);
    t.after(ui.close);
    await ui.ready({ entryId: "saved" });
    const input = ui.input;
    ui.window.document.querySelector("contentful-entry-editor")!.remove();
    pending.resolve(response(page([summary("saved", "Late title")])));
    await settle();
    assert.equal(input.value, "Saved entry: saved");
});

test("entry browser: disconnect completes a queued keyboard render without rejection", async (t) => {
    const ui = browser(() => response(page([summary("first")])));
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    await ui.key("Escape");
    const pending = ui.key("ArrowDown");
    ui.window.document.querySelector("contentful-entry-editor")!.remove();
    await assert.doesNotReject(pending);
});

test("entry browser: pagehide clears queued active-option state", async (t) => {
    const ui = browser(() => response(page([summary("first")])));
    t.after(ui.close);
    await ui.ready();
    await ui.open();
    await settle();
    const pending = ui.key("ArrowDown");
    ui.window.dispatchEvent(new ui.window.Event("pagehide"));
    await pending;
    assert.equal(ui.input.getAttribute("aria-activedescendant"), null);
});
