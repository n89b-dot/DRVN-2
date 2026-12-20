import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 9: a profile form saves only over the profile it loaded.
 * One drawn over a failed read sends no revision and is refused; one loaded
 * before another save is refused rather than writing over it.
 */

const mocks = vi.hoisted(() => ({ update: vi.fn(), filters: [] as unknown[][], written: null as unknown }));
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
      builder.update = (value: unknown) => {
        mocks.update(value);
        return builder;
      };
      for (const method of ["select", "eq"]) {
        builder[method] = (...args: unknown[]) => {
          mocks.filters.push([method, ...args]);
          return builder;
        };
      }
      builder.maybeSingle = async () => ({ data: mocks.written, error: null });
      return builder;
    },
  }),
}));

const { updateProfile } = await import("./actions");

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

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
