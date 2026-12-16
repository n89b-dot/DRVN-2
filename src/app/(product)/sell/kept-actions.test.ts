import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * pickUpPhotos (6.3e): a failed read is never told as photos gone. When the
 * server can't tell which kept photos are still there it says `checked:
 * false`, and the form keeps them and says they couldn't be loaded.
 */

const state = vi.hoisted(() => ({
  user: { id: "member-1" } as { id: string } | null,
  rows: [] as { url: string; created_at: string; consumed_at: string | null }[] | null,
  error: null as { message: string } | null,
  throws: false,
  signs: true,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/photo-urls", () => ({ canonicalPhotoUrl: (url: string) => url.split("?")[0] }));
vi.mock("@/lib/supabase/photo-signing", () => ({
  signedOwnPhotoUrl: async (url: string) => (state.signs ? `${url}?token=new` : url),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    if (state.throws) throw new Error("no connection");
    const query = {
      select: () => query,
      eq: () => query,
      in: () => query,
      limit: async () => ({ data: state.rows, error: state.error }),
    };
    return { auth: { getUser: async () => ({ data: { user: state.user } }) }, from: () => query };
  },
}));

const { pickUpPhotos } = await import("./kept-actions");

const A = "https://store.test/storage/v1/object/public/listings/member-1/a.jpg";
const B = "https://store.test/storage/v1/object/public/listings/member-1/b.jpg";

beforeEach(() => {
  Object.assign(state, {
    user: { id: "member-1" },
    rows: [{ url: A, created_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(), consumed_at: null }],
    error: null,
    throws: false,
    signs: true,
  });
});

describe("which kept photos may come back (6.3e)", () => {
  it("gives back the ones the server still holds and leaves out the rest", async () => {
    await expect(pickUpPhotos([`${A}?token=old`, `${B}?token=old`])).resolves.toEqual({
      checked: true,
      back: { [`${A}?token=old`]: `${A}?token=new` },
    });
  });

  it("says it couldn't tell when the read fails, when there is no session, when a link can't be signed, or when the request breaks", async () => {
    state.error = { message: "timeout" };
    await expect(pickUpPhotos([A])).resolves.toEqual({ checked: false });
    state.error = null;
    state.rows = null;
    await expect(pickUpPhotos([A])).resolves.toEqual({ checked: false });
    state.rows = [{ url: A, created_at: new Date().toISOString(), consumed_at: null }];
    state.user = null;
    await expect(pickUpPhotos([A])).resolves.toEqual({ checked: false });
    state.user = { id: "member-1" };
    state.signs = false;
    await expect(pickUpPhotos([A])).resolves.toEqual({ checked: false });
    state.signs = true;
    state.throws = true;
    await expect(pickUpPhotos([A])).resolves.toEqual({ checked: false });
  });

  it("nothing asked is nothing to check", async () => {
    await expect(pickUpPhotos([])).resolves.toEqual({ checked: true, back: {} });
  });
});
