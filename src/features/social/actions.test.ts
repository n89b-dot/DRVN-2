import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  reportError: vi.fn(),
  allowAction: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/monitoring", () => ({ reportError: mocks.reportError }));
vi.mock("@/lib/rate-limit", () => ({
  allowAction: mocks.allowAction,
  rateLimitMessage: () => "slow down",
  RATE_LIMITS: { follow: { action: "follow" }, react: { action: "react" } },
}));

import { removeFollow, removeSave, toggleFollow, toggleLike, toggleSave } from "./actions";

describe("social relationship actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mocks.allowAction.mockResolvedValue(true);
  });

  it("throttles turning likes and follows on, never turning them off or saving", async () => {
    mocks.rpc.mockImplementation(async (_name, args: { p_active: boolean }) => ({ data: args.p_active, error: null }));
    mocks.allowAction.mockResolvedValue(false);

    await expect(toggleFollow("profile", "target-1", "/home", true)).resolves.toEqual({ error: "slow down" });
    await expect(toggleLike("car", "target-1", "/home", true)).resolves.toEqual({ error: "slow down" });
    expect(mocks.allowAction.mock.calls.map(([rule, subject]) => [rule.action, subject])).toEqual([
      ["follow", "user-1"],
      ["react", "user-1"],
    ]);
    expect(mocks.rpc).not.toHaveBeenCalled();

    await expect(toggleFollow("profile", "target-1", "/home", false)).resolves.toEqual({ following: false });
    await expect(toggleSave("listing", "target-1", "/home", true)).resolves.toEqual({ saved: true });
    expect(mocks.allowAction).toHaveBeenCalledTimes(2);
  });

  it("sends the desired state so repeated save, like, and follow requests converge", async () => {
    mocks.rpc.mockImplementation(async (_name, args: { p_active: boolean }) => ({ data: args.p_active, error: null }));

    await expect(toggleSave("car", "target-1", "/home", true)).resolves.toEqual({ saved: true });
    await expect(toggleSave("car", "target-1", "/home", true)).resolves.toEqual({ saved: true });
    await expect(toggleLike("car", "target-1", "/home", false)).resolves.toEqual({ liked: false });
    await expect(toggleFollow("profile", "target-1", "/home", true)).resolves.toEqual({ following: true });

    expect(mocks.rpc.mock.calls.map(([, args]) => args.p_active)).toEqual([true, true, false, true]);
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(4);
  });

  it("returns stable user feedback and does not revalidate after a failed write", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "database unavailable" } });

    await expect(toggleSave("listing", "target-1", "/marketplace", true)).resolves.toEqual({ error: "Couldn't update that. Try again." });
    expect(mocks.reportError).toHaveBeenCalledOnce();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("N61: a save of something deleted says so instead of asking to try again", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "23503", message: "That is no longer there" } });

    await expect(toggleSave("listing", "target-1", "/marketplace", true)).resolves.toEqual({ error: "That's no longer on DRVN." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("uses the same idempotent write for saved-page removals", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    const save = new FormData();
    save.set("target_type", "listing");
    save.set("target_id", "target-1");
    const follow = new FormData();
    follow.set("target_type", "profile");
    follow.set("target_id", "target-2");

    await expect(removeSave({}, save)).resolves.toEqual({});
    await expect(removeFollow({}, follow)).resolves.toEqual({});
    expect(mocks.rpc.mock.calls.map(([, args]) => args.p_active)).toEqual([false, false]);
    expect(mocks.revalidatePath).toHaveBeenNthCalledWith(1, "/saved");
    expect(mocks.revalidatePath).toHaveBeenNthCalledWith(2, "/saved");
  });

  it("a saved post cannot be removed through the action: posting is off and the database refuses it", async () => {
    const save = new FormData();
    save.set("target_type", "post");
    save.set("target_id", "target-1");

    await expect(removeSave({}, save)).resolves.toEqual({ error: "That saved item couldn't be removed." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("a car cannot be followed or unfollowed through the app: only a member can be followed", async () => {
    // The argument's type is not enforced over the wire.
    const followCar = toggleFollow as unknown as (type: string, id: string, path: string, on: boolean) => ReturnType<typeof toggleFollow>;
    await expect(followCar("car", "car-1", "/cars/rx7", true)).resolves.toEqual({ error: "Only a member can be followed." });

    const follow = new FormData();
    follow.set("target_type", "car");
    follow.set("target_id", "car-1");
    await expect(removeFollow({}, follow)).resolves.toEqual({ error: "That follow couldn't be removed." });

    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.allowAction).not.toHaveBeenCalled();
  });
});
