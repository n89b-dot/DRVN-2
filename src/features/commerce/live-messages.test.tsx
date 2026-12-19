// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Second review, finding 1: LiveInbox is on every signed-in page, so it is
 *  what keeps an unsent reply to the account that wrote it. */

const mocks = vi.hoisted(() => ({ auth: null as null | ((event: string, session: unknown) => void), unsubscribe: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    const channel = { on: () => channel, subscribe: () => channel };
    return {
      auth: {
        getSession: async () => ({ data: { session: null } }),
        onAuthStateChange: (listener: typeof mocks.auth) => {
          mocks.auth = listener;
          return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
        },
      },
      channel: () => channel,
      removeChannel: vi.fn(),
    };
  },
}));

const { LiveInbox } = await import("./live-messages");
const { draftKey, forgetDraftsForTest, getDraft, updateDraft } = await import("./conversation-drafts");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const draw = async (userId: string) => {
  await act(async () => root.render(<LiveInbox userId={userId} />));
  await vi.waitFor(() => expect(mocks.auth).not.toBeNull());
};
const write = (me: string) => updateDraft(draftKey(me, "other"), () => ({ body: "Unsent", dealKey: "order:o1" }));
const words = (me: string) => getDraft(draftKey(me, "other")).body;

beforeEach(() => {
  forgetDraftsForTest();
  mocks.auth = null;
  root = createRoot(document.createElement("div"));
});
afterEach(() => act(() => root.unmount()));

it("another member in this tab discards the last one's drafts, and keeps their own", async () => {
  await draw("anna");
  write("anna");
  write("ben");
  await draw("ben");
  expect(words("anna")).toBe("");
  expect(words("ben")).toBe("Unsent");
});

it("a renewed session keeps the drafts; signing out, or someone else, discards them", async () => {
  await draw("anna");
  write("anna");
  mocks.auth!("INITIAL_SESSION", null);
  mocks.auth!("TOKEN_REFRESHED", { user: { id: "anna" } });
  expect(words("anna")).toBe("Unsent");
  mocks.auth!("SIGNED_IN", { user: { id: "ben" } });
  expect(words("anna")).toBe("");
  write("anna");
  mocks.auth!("SIGNED_OUT", null);
  expect(words("anna")).toBe("");
});
