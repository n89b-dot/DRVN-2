import { describe, expect, it } from "vitest";

import { saveSaid } from "./car-save";

describe("what Manage's one Save says (7.2c, ruling 6)", () => {
  it("both halves saved", () => {
    expect(saveSaid({ ok: "Saved." }, { ok: "Saved." })).toEqual({ kind: "ok", message: "Saved." });
  });
  it("the details' own note is kept", () => {
    const note = "Saved — but the VIN couldn't be decoded right now, so check make/model/year yourself.";
    expect(saveSaid({ ok: note }, null)).toEqual({ kind: "ok", message: note });
  });
  it("the details saved and the lines didn't: says exactly that", () => {
    expect(saveSaid({ ok: "Saved." }, { error: "Someone else changed this list." })).toEqual({
      kind: "error",
      message: "The details saved, but what's on it didn't: Someone else changed this list. Your lines are still here.",
    });
  });
  it("the lines saved and the details didn't", () => {
    expect(saveSaid({ error: "Make is required." }, { ok: "Saved." }).message).toBe(
      "What's on it saved, but the details didn't: Make is required. What you typed is still here.",
    );
  });
  it("neither saved", () => {
    expect(saveSaid({ error: "A." }, { error: "B." })).toEqual({
      kind: "error",
      message: "Nothing saved. The details: A. What's on it: B. Everything you typed is still here.",
    });
  });
  it("one half alone failing says only its own reason", () => {
    expect(saveSaid({ error: "Make is required." }, null)).toEqual({ kind: "error", message: "Make is required." });
    expect(saveSaid(null, { error: "B." }).message).toBe("What's on it didn't save: B. Your lines are still here.");
  });
  it("a lost answer on the lines says it may have saved, and that saving again is safe", () => {
    expect(saveSaid({ ok: "Saved." }, { error: "lost", unsure: true }).message).toBe(
      "The details saved, but we couldn't confirm what's on it saved. Save again; it won't be saved twice. Your lines are still here.",
    );
  });
  it("nothing to save", () => {
    expect(saveSaid(null, null)).toEqual({ kind: "ok", message: "Nothing has changed since the last save." });
  });
});
