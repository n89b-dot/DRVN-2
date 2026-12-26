import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 9: a profile form saves only over the profile it loaded.
 * One drawn over a failed read sends no revision and is refused; one loaded
 * before another save is refused rather than writing over it.
 */

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  filters: [] as unknown[][],
  written: null as unknown,
  stored: { country: null, avatar_url: null } as unknown,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    from: () => {
      const builder: Record<string, unknown> = {};
      let updating = false;
      builder.update = (value: unknown) => {
        updating = true;
        mocks.update(value);
        return builder;
      };
      for (const method of ["select", "eq"]) {
        builder[method] = (...args: unknown[]) => {
          mocks.filters.push([method, ...args]);
          return builder;
        };
      }
      // The save answers with the row it wrote; a read answers with the stored profile.
      builder.maybeSingle = async () => ({ data: updating ? mocks.written : mocks.stored, error: null });
      return builder;
    },
  }),
}));

const { updateProfile } = await import("./actions");

/** A post from the one profile form: it always sends the country and the store note. */
function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ country: "", store_note: "", ...fields })) data.set(key, value);
  return data;
}

const REVISION = "2026-12-17T10:00:00+00:00";

beforeEach(() => {
  mocks.update.mockReset();
  mocks.filters.length = 0;
  mocks.written = { updated_at: "2026-12-17T10:05:00.000001+00:00" };
});

describe("saving a profile over the one that loaded (round 9, finding 9)", () => {
  it("refuses a form with no loaded revision, writing nothing", async () => {
    const result = await updateProfile({}, form({ display_name: "Dana" }));
    expect(result.error).toContain("didn't load your profile");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("writes only over the revision it loaded, and hands back the new one", async () => {
    const result = await updateProfile({}, form({ display_name: "Dana", profile_revision: "2026-12-17T10:00:00+00:00" }));
    expect(mocks.filters).toContainEqual(["eq", "updated_at", "2026-12-17T10:00:00+00:00"]);
    expect(result).toEqual({ ok: "Sheet saved.", revision: "2026-12-17T10:05:00.000001+00:00" });
  });

  it("says the profile changed when the revision no longer matches", async () => {
    mocks.written = null;
    const result = await updateProfile({}, form({ display_name: "Dana", profile_revision: "2026-12-17T10:00:00+00:00" }));
    expect(result.error).toBe("Your profile changed since this page loaded. Reload it, then save again.");
  });
});

describe("a profile has no bio (Neil, 18 and 19 Dec 2026)", () => {
  it("a save that still sends one, from an old form, writes nothing for it", async () => {
    await updateProfile({}, form({ display_name: "Dana", bio: "Sent by an old form", profile_revision: "2026-12-17T10:00:00+00:00" }));
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.update.mock.calls[0][0]).not.toHaveProperty("bio");
  });
});

describe("one profile form, one way to save it", () => {
  it("writes every field the form holds, whichever page it was on", async () => {
    await updateProfile(
      {},
      form({
        display_name: "Dana",
        headline: "E46 owner",
        location: "Boise",
        country: "US",
        store_note: "  Posted   within two days. ",
        link_website: "https://dana.example",
        link_instagram: "not a link",
        profile_revision: REVISION,
      }),
    );
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.update.mock.calls[0][0]).toEqual({
      display_name: "Dana",
      headline: "E46 owner",
      location: "Boise",
      country: "US",
      region: null,
      store_note: "Posted within two days.",
      links: [{ label: "website", url: "https://dana.example" }],
    });
  });

  it("clears the country and the store note when the form sends them empty", async () => {
    await updateProfile({}, form({ display_name: "Dana", profile_revision: REVISION }));
    expect(mocks.update.mock.calls[0][0]).toMatchObject({ country: null, store_note: null });
  });

  it("refuses a post that leaves either out, so an out-of-date page can't blank them", async () => {
    for (const missing of ["country", "store_note"]) {
      const data = form({ display_name: "Dana", profile_revision: REVISION });
      data.delete(missing);
      const result = await updateProfile({}, data);
      expect(result.error, missing).toBe("This form is out of date. Reload the page and try again.");
    }
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuses a store note over 180 characters and a country off the list", async () => {
    expect((await updateProfile({}, form({ display_name: "Dana", store_note: "n".repeat(181), profile_revision: REVISION }))).error).toBe(
      "Keep the store note under 180 characters.",
    );
    expect((await updateProfile({}, form({ display_name: "Dana", country: "ZZ", profile_revision: REVISION }))).error).toBe("Pick a country from the list.");
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
