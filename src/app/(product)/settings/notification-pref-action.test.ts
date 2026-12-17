import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 19: a switch's save sets that one preference inside the
 * database, so two tabs never write over each other's changes.
 */

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "member-1" } } }) },
    rpc: mocks.rpc,
    from: mocks.from,
  }),
}));

const { saveNotificationPref } = await import("./settings-actions");

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.from.mockReset();
});

describe("saving one notification switch (round 9, finding 19)", () => {
  it("sets only the switch that moved, never the whole set", async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    await expect(saveNotificationPref("reviews", false)).resolves.toEqual({ ok: "Saved" });
    expect(mocks.rpc).toHaveBeenCalledWith("set_my_notification_pref", { p_key: "reviews", p_on: false });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("refuses a key the page doesn't know, and says a save that didn't land", async () => {
    await expect(saveNotificationPref("not_a_pref", true)).resolves.toHaveProperty("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(saveNotificationPref("reviews", true)).resolves.toHaveProperty("error");
  });
});
