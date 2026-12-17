import { describe, expect, it } from "vitest";

import { saveSaid, type DetailsHalf, type Half } from "./car-save";

const LINES: Record<string, Half> = {
  saved: { ok: "Saved." },
  failed: { error: "Someone else changed this list." },
  unsure: { error: "lost", unsure: true },
  unchanged: null,
};

describe("what Manage's one Save says (7.2c, ruling 6)", () => {
  it("both halves saved", () => {
    expect(saveSaid({ ok: "Saved." }, { ok: "Saved." })).toEqual({ kind: "ok", message: "Saved." });
  });
  it("the details' own note is kept", () => {
    const note = "Saved — but the VIN couldn't be decoded right now, so check make/model/year yourself.";
    expect(saveSaid({ ok: note }, null)).toEqual({ kind: "ok", message: note });
  });
  it("the details saved and the lines didn't: says exactly that", () => {
    expect(saveSaid({ ok: "Saved." }, LINES.failed)).toEqual({
      kind: "error",
      message: "The details saved. What's on it didn't save: Someone else changed this list. What you typed is still here.",
    });
  });
  it("the lines saved and the details didn't", () => {
    expect(saveSaid({ error: "Make is required." }, { ok: "Saved." }).message).toBe(
      "The details didn't save: Make is required. What's on it saved. What you typed is still here.",
    );
  });
  it("neither saved, known for certain", () => {
    expect(saveSaid({ error: "A." }, { error: "B." })).toEqual({
      kind: "error",
      message: "Nothing saved. The details: A. What's on it: B. What you typed is still here.",
    });
  });
  it("one half alone failing says only its own reason", () => {
    expect(saveSaid({ error: "Make is required." }, null).message).toBe("The details didn't save: Make is required. What you typed is still here.");
    expect(saveSaid(null, { error: "B." }).message).toBe("What's on it didn't save: B. What you typed is still here.");
  });
  it("a lost answer on the lines says it may have saved, and that saving again is safe", () => {
    expect(saveSaid({ ok: "Saved." }, LINES.unsure).message).toBe(
      "The details saved. We couldn't confirm what's on it saved. Save again; it won't be saved twice. What you typed is still here.",
    );
  });
  it("nothing to save", () => {
    expect(saveSaid(null, null)).toEqual({ kind: "ok", message: "Nothing has changed since the last save." });
  });

  describe("the details saved but My main car didn't change", () => {
    const main: DetailsHalf = { ok: "Saved.", main: { error: "That car isn't yours." } };
    for (const [name, lines] of Object.entries(LINES)) {
      it(`with the lines ${name}: the details are said to have saved, never that nothing did`, () => {
        const said = saveSaid(main, lines);
        expect(said.kind).toBe("error");
        expect(said.message).toMatch(/^The details saved, but your main car didn't change: That car isn't yours\./);
        expect(said.message).not.toMatch(/Nothing saved|details didn't|rest of the details/);
        if (name === "saved") expect(said.message).toContain("What's on it saved.");
        if (name === "failed") expect(said.message).toContain("What's on it didn't save: Someone else changed this list.");
        if (name === "unsure") expect(said.message).toContain("We couldn't confirm what's on it saved. Save again");
        if (name === "unchanged") expect(said.message).not.toContain("What's on it");
      });
    }
    it("a lost answer about the main car says only that it couldn't be confirmed", () => {
      expect(saveSaid({ ok: "Saved.", main: { error: "lost", unsure: true } }, null).message).toBe(
        "The details saved, but we couldn't confirm your main car changed. Save again; it won't be saved twice. What you typed is still here.",
      );
    });
  });

  describe("the answer about the details was lost", () => {
    const lost: DetailsHalf = { error: "lost", unsure: true };
    for (const [name, lines] of Object.entries(LINES)) {
      it(`with the lines ${name}: never says the details didn't save`, () => {
        const said = saveSaid(lost, lines);
        expect(said.kind).toBe("error");
        expect(said.message).toMatch(/^We couldn't confirm the details saved\./);
        expect(said.message).not.toMatch(/Nothing saved|details didn't|lost/);
        expect(said.message).toContain("Save again; it won't be saved twice.");
        if (name === "saved") expect(said.message).toContain("What's on it saved.");
        if (name === "failed") expect(said.message).toContain("What's on it didn't save: Someone else changed this list.");
        if (name === "unsure") expect(said.message).toContain("We couldn't confirm what's on it saved.");
        if (name === "unchanged") expect(said.message).not.toContain("What's on it");
      });
    }
  });
});
