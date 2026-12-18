// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 7.2, ruling 4: notifications save the moment a switch moves; a save that
 * fails puts the switch back and says so.
 */

const mocks = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("./settings-actions", () => ({ saveNotificationPref: mocks.save }));

const { NotificationSwitches } = await import("./notification-switches");

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  mocks.save.mockReset();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container.remove();
});

const sw = (key: string) => container.querySelector(`#pref-${key}`) as HTMLInputElement;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

async function draw(initial: unknown) {
  await act(async () => {
    root = createRoot(container);
    root.render(<NotificationSwitches initial={initial} />);
  });
}

describe("Settings → Notifications (7.2)", () => {
  it("draws every preference as a switch in its group, with no Save button", async () => {
    await draw({ listing_saves: false });
    expect(container.querySelectorAll('input[role="switch"]')).toHaveLength(10);
    expect(sw("listing_saves").checked).toBe(false);
    expect(sw("questions").checked).toBe(true);
    expect([...container.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Buying and selling", "People"]);
    expect(container.querySelector('button[type="submit"]')).toBeNull();
  });

  it("saves only the switch that moved, the moment it moves, and says Saved (round 9, finding 19)", async () => {
    mocks.save.mockResolvedValue({ ok: "Saved" });
    await draw({});
    await act(async () => sw("reviews").click());
    await flush();
    expect(mocks.save).toHaveBeenCalledOnce();
    // One key: another tab's changes to the rest are never sent back.
    expect(mocks.save.mock.calls[0]).toEqual(["reviews", false]);
    expect(sw("reviews").checked).toBe(false);
    expect(container.textContent).toContain("Saved. Each switch saves as you change it.");
  });

  it("puts a switch back and says so when its save fails", async () => {
    mocks.save.mockResolvedValue({ error: "That didn't save, so the switch is back as it was. Try again." });
    await draw({});
    await act(async () => sw("questions").click());
    await flush();
    expect(sw("questions").checked).toBe(true);
    expect(sw("questions").getAttribute("aria-invalid")).toBe("true");
    expect(container.textContent).toContain("That didn't save, so the switch is back as it was.");
  });

  it("never writes a failed switch's value with a later save: each save carries its own switch only", async () => {
    let failFirst!: (value: { error: string }) => void;
    mocks.save
      .mockImplementationOnce(() => new Promise((resolve) => (failFirst = resolve)))
      .mockResolvedValueOnce({ ok: "Saved" });
    await draw({});
    // A moves, then B moves while A's save is still out.
    await act(async () => sw("questions").click());
    await act(async () => sw("reviews").click());
    expect(mocks.save).toHaveBeenCalledTimes(1);
    await act(async () => failFirst({ error: "That didn't save, so the switch is back as it was. Try again." }));
    await flush();
    expect(mocks.save).toHaveBeenCalledTimes(2);
    // B's save carries B alone, never A's failed value (off).
    expect(mocks.save.mock.calls[1]).toEqual(["reviews", false]);
    expect(sw("questions").checked).toBe(true);
    expect(sw("reviews").checked).toBe(false);
  });

  it("a quick off, on, off whose first save fails ends off, as the database has it (round 9, finding 14)", async () => {
    const answers: ((value: { ok?: string; error?: string }) => void)[] = [];
    mocks.save.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    await draw({});
    expect(sw("questions").checked).toBe(true);
    await act(async () => sw("questions").click());
    await act(async () => sw("questions").click());
    await act(async () => sw("questions").click());
    expect(sw("questions").checked).toBe(false);
    await act(async () => answers[0]({ error: "That didn't save, so the switch is back as it was. Try again." }));
    await flush();
    // The older failure never undoes the newer change.
    expect(sw("questions").checked).toBe(false);
    await act(async () => answers[1]({ ok: "Saved" }));
    await flush();
    await act(async () => answers[2]({ ok: "Saved" }));
    await flush();
    expect(mocks.save.mock.calls.map((call) => call[1])).toEqual([false, true, false]);
    expect(sw("questions").checked).toBe(false);
    expect(sw("questions").getAttribute("aria-invalid")).not.toBe("true");
    expect(container.textContent).toContain("Saved. Each switch saves as you change it.");
  });

  it("the newest change failing puts the switch back to what last saved, not to the change before it", async () => {
    const answers: ((value: { ok?: string; error?: string }) => void)[] = [];
    mocks.save.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    await draw({});
    await act(async () => sw("questions").click()); // off
    await act(async () => sw("questions").click()); // on
    await act(async () => answers[0]({ error: "That didn't save, so the switch is back as it was. Try again." }));
    await flush();
    await act(async () => answers[1]({ error: "That didn't save, so the switch is back as it was. Try again." }));
    await flush();
    // Nothing saved: on, as it started.
    expect(sw("questions").checked).toBe(true);
    expect(sw("questions").getAttribute("aria-invalid")).toBe("true");
  });

  it("one switch's error stays when another switch saves", async () => {
    mocks.save.mockResolvedValueOnce({ error: "That didn't save, so the switch is back as it was. Try again." }).mockResolvedValueOnce({ ok: "Saved" });
    await draw({});
    await act(async () => sw("questions").click());
    await flush();
    await act(async () => sw("reviews").click());
    await flush();
    expect(sw("questions").getAttribute("aria-invalid")).toBe("true");
    expect(sw("reviews").checked).toBe(false);
  });
});
