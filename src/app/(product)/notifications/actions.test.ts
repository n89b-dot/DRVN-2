import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  redirect: vi.fn(),
  reportError: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser }, from: mocks.from }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath, revalidateTag: mocks.revalidateTag }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/monitoring", () => ({ reportError: mocks.reportError }));

import { markAllNotificationsRead, markNotificationRead, markUnlinkedNoticesRead } from "./actions";

function chain(result: { data: unknown; error: unknown }, singleResult = result) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "update", "eq", "is", "in"]) builder[method] = vi.fn(() => builder);
  builder.maybeSingle = vi.fn(async () => singleResult);
  builder.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(resolve(result));
  return builder;
}

describe("notification read actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  });

  it("returns the destination only after the unread row is persistently updated", async () => {
    const lookup = chain({ data: null, error: null }, { data: { href: "/orders/1", read_at: null }, error: null });
    const update = chain({ data: [{ id: "notice-1" }], error: null }, { data: { id: "notice-1" }, error: null });
    mocks.from.mockReturnValueOnce(lookup).mockReturnValueOnce(update);

    await expect(markNotificationRead("notice-1")).resolves.toEqual({ href: "/orders/1" });
    // N57: the member's own list, nothing else — opening one notification
    // used to revalidate `/` as a layout, clearing every page and all the
    // shared public data for everyone.
    expect(mocks.revalidatePath.mock.calls).toEqual([["/notifications"]]);
    expect(mocks.revalidateTag).not.toHaveBeenCalled();
  });

  it("keeps navigation on notifications and exposes feedback when persistence fails", async () => {
    const lookup = chain({ data: null, error: null }, { data: { href: "/orders/1", read_at: null }, error: null });
    const update = chain({ data: null, error: { message: "write failed" } }, { data: null, error: { message: "write failed" } });
    mocks.from.mockReturnValueOnce(lookup).mockReturnValueOnce(update);

    await expect(markNotificationRead("notice-1")).resolves.toEqual({ error: "write_failed" });
    expect(mocks.reportError).toHaveBeenCalledOnce();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("returns the persisted mark-all count and reports a failed batch", async () => {
    mocks.from.mockReturnValueOnce(chain({ data: [{ id: "1" }, { id: "2" }], error: null }));
    await expect(markAllNotificationsRead()).resolves.toEqual({ marked: 2 });
    expect(mocks.revalidatePath.mock.calls).toEqual([["/notifications"]]);
    expect(mocks.revalidateTag).not.toHaveBeenCalled();

    mocks.from.mockReturnValueOnce(chain({ data: null, error: { message: "write failed" } }));
    await expect(markAllNotificationsRead()).resolves.toEqual({ error: "Couldn't mark notifications as read. Try again." });
    expect(mocks.reportError).toHaveBeenCalledOnce();
  });

  // 7.2d: a notice with no link is read once the list is really open.
  it("marks only the caller's own unread notices with no link, from the ids on the page", async () => {
    const update = chain({ data: [{ id: "6f1c1f5e-8a7b-4c1d-9e2f-0a1b2c3d4e5f" }], error: null });
    mocks.from.mockReturnValueOnce(update);
    const id = "6f1c1f5e-8a7b-4c1d-9e2f-0a1b2c3d4e5f";
    await expect(markUnlinkedNoticesRead([id, id, "not-an-id"])).resolves.toEqual({ marked: 1 });
    expect(update.eq).toHaveBeenCalledWith("user_id", "user-1");
    expect(update.in).toHaveBeenCalledWith("id", [id]);
    expect(update.is).toHaveBeenCalledWith("href", null);
    expect(update.is).toHaveBeenCalledWith("read_at", null);
    // The page isn't revalidated: the dots stay while the member reads.
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("asks nothing for no ids and says a failed write", async () => {
    await expect(markUnlinkedNoticesRead([])).resolves.toEqual({ marked: 0 });
    expect(mocks.from).not.toHaveBeenCalled();
    mocks.from.mockReturnValueOnce(chain({ data: null, error: { message: "boom" } }));
    await expect(markUnlinkedNoticesRead(["6f1c1f5e-8a7b-4c1d-9e2f-0a1b2c3d4e5f"])).resolves.toEqual({ error: "failed" });
    expect(mocks.reportError).toHaveBeenCalled();
  });
});

