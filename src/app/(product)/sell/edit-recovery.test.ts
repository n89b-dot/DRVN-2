import { describe, expect, it } from "vitest";

import { editFingerprint, recoveredEditSaid, requestForEdit, settleEarlierEdits, type EditCheck } from "./edit-recovery";

/** A status check that answers from a table and records what it was asked. */
function checker(answers: Record<string, EditCheck>) {
  const asked: string[] = [];
  const check = async (requestId: string) => {
    asked.push(requestId);
    return answers[requestId];
  };
  return { asked, check };
}

describe("settleEarlierEdits", () => {
  it("hands back the version an earlier save produced", async () => {
    const { check } = checker({ a: { outcome: "saved", version: "2026-10-04T10:00:01.000Z" } });
    expect(await settleEarlierEdits(["a"], check)).toEqual({
      outcome: "saved",
      version: "2026-10-04T10:00:01.000Z",
    });
  });

  it("says none when the server has no record of any earlier save", async () => {
    const { asked, check } = checker({ a: { outcome: "not_found" }, b: { outcome: "not_found" } });
    expect(await settleEarlierEdits(["a", "b"], check)).toEqual({ outcome: "none" });
    expect(asked).toEqual(["a", "b"]);
  });

  // The case behind the false "another tab" message: a check that couldn't
  // be made must never be read as "it didn't save".
  it("stays unknown while any earlier save can't be checked", async () => {
    const { check } = checker({ a: { outcome: "unavailable" }, b: { outcome: "not_found" } });
    expect(await settleEarlierEdits(["a", "b"], check)).toEqual({ outcome: "unknown" });
  });

  it("a save found committed settles it, whatever the others answered", async () => {
    const { asked, check } = checker({
      a: { outcome: "unavailable" },
      b: { outcome: "saved", version: "v1" },
      c: { outcome: "not_found" },
    });
    expect(await settleEarlierEdits(["a", "b", "c"], check)).toEqual({ outcome: "saved", version: "v1" });
    // They all started from one version, so only one can have committed.
    expect(asked).toEqual(["a", "b"]);
  });

  it("asks nothing when there is nothing earlier", async () => {
    const { asked, check } = checker({});
    expect(await settleEarlierEdits([], check)).toEqual({ outcome: "none" });
    expect(asked).toEqual([]);
  });

  // The form's check rethrows a redirect (a signed-out session) for Next to
  // follow; it must not be swallowed into an answer here.
  it("lets a thrown check through", async () => {
    const check = async () => {
      throw new Error("NEXT_REDIRECT");
    };
    await expect(settleEarlierEdits(["a"], check)).rejects.toThrow("NEXT_REDIRECT");
  });
});

describe("editFingerprint", () => {
  const draft = (price: string, version: string, requestId?: string) => {
    const formData = new FormData();
    formData.set("id", "listing");
    formData.set("expected_updated_at", version);
    formData.set("price", price);
    if (requestId) formData.set("request_id", requestId);
    return formData;
  };

  it("is the same for the same draft, whichever request carries it", () => {
    expect(editFingerprint(draft("97.00", "v0", "one"))).toBe(editFingerprint(draft("97.00", "v0", "two")));
    expect(editFingerprint(draft("97.00", "v0", "one"))).toBe(editFingerprint(draft("97.00", "v0")));
  });

  it("changes with a field, and with the version the edit starts from", () => {
    expect(editFingerprint(draft("96.00", "v0"))).not.toBe(editFingerprint(draft("97.00", "v0")));
    expect(editFingerprint(draft("97.00", "v1"))).not.toBe(editFingerprint(draft("97.00", "v0")));
  });

  // After an earlier save's version is adopted, the next submit of the same
  // draft must recognise itself: set() keeps the field where it was.
  it("matches the form's own next submit after the expected version is replaced", () => {
    const sent = draft("96.00", "v0", "one");
    sent.set("expected_updated_at", "v1");
    expect(editFingerprint(sent)).toBe(editFingerprint(draft("96.00", "v1")));
  });
});

describe("a photo's size is not a change to the edit (Tuner 5.1)", () => {
  const photos = (sized: boolean) =>
    JSON.stringify([
      { url: "https://proj.supabase.co/storage/v1/object/public/listing-images/me/a.webp", alt: "Front", ...(sized ? { width: 1600, height: 1200 } : {}) },
      { url: "https://proj.supabase.co/storage/v1/object/public/listing-images/me/b.webp", alt: null },
    ]);
  const draft = (images: string) => {
    const formData = new FormData();
    formData.set("id", "listing");
    formData.set("expected_updated_at", "v0");
    formData.set("price", "97.00");
    formData.set("image_urls", images);
    return formData;
  };

  it("leaves sizes out of the fingerprint, and still sees a changed photo", () => {
    expect(editFingerprint(draft(photos(true)))).toBe(editFingerprint(draft(photos(false))));
    expect(editFingerprint(draft(photos(false).replace("Front", "Back")))).not.toBe(editFingerprint(draft(photos(false))));
  });

  it("keeps the request id when a size arrives between two submits", () => {
    let n = 0;
    const newId = () => `request-${++n}`;
    const first = requestForEdit(null, draft(photos(false)), newId);
    // Sent, never answered: the form marks it unconfirmed and the member retries.
    const sent = { ...first.request, unconfirmed: true };
    const retry = requestForEdit(sent, draft(photos(true)), newId);
    expect(retry.request.id).toBe(first.request.id);
    expect(retry.earlier).toBeNull();
    // A change the member made is a new request, and the unanswered one is kept to check.
    const edited = draft(photos(true));
    edited.set("price", "96.00");
    const next = requestForEdit(sent, edited, newId);
    expect(next.request.id).toBe("request-2");
    expect(next.earlier).toBe(first.request.id);
  });
});

describe("recoveredEditSaid (round 9, finding 11)", () => {
  const saved = (live: boolean | null, agent: "on" | "paused" | "off" | null) => ({ outcome: "saved" as const, version: "v", live, agent });

  it("publishing: says whether it is live, then the agent's limits", () => {
    expect(recoveredEditSaid({ publishing: true, agent: null }, saved(true, null))).toEqual({ ok: "Published. It's on the market now." });
    expect(recoveredEditSaid({ publishing: true, agent: "on" }, saved(true, "on"))).toEqual({ ok: "Published. It's on the market now." });
    expect(recoveredEditSaid({ publishing: true, agent: "on" }, saved(true, "off")).ok).toBe(
      "Published. It's on the market now, but your agent's limits aren't set. Save again to set them."
    );
    expect(recoveredEditSaid({ publishing: true, agent: "on" }, saved(false, "off"))).toEqual({
      error: "Saved as a draft, but not published. Publish again to put it on the market.",
    });
    expect(recoveredEditSaid({ publishing: true, agent: null }, saved(null, null)).error).toContain("couldn't check whether it was published");
  });

  it("an edit: Listing updated only when the agent's limits asked for are in place", () => {
    expect(recoveredEditSaid({ publishing: false, agent: null }, saved(true, null))).toEqual({ ok: "Listing updated." });
    expect(recoveredEditSaid({ publishing: false, agent: "on" }, saved(true, "on"))).toEqual({ ok: "Listing updated." });
    expect(recoveredEditSaid({ publishing: false, agent: "on" }, saved(true, "paused")).ok).toContain("it is paused and isn't handling offers");
    expect(recoveredEditSaid({ publishing: false, agent: "off" }, saved(true, "on")).ok).toContain("your agent is still handling offers");
    expect(recoveredEditSaid({ publishing: false, agent: "on" }, saved(true, null)).ok).toContain("we couldn't check whether your agent's limits are set");
  });
});
