// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 7.2: Delete your account is its own pane; the delete is its one black
 * button, sent with the typed DELETE and the password. This is the test that
 * presses Delete account.
 */

const mocks = vi.hoisted(() => ({ del: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/lib/google-sign-in", () => ({ startGoogleSignIn: vi.fn() }));
vi.mock("../garage/actions", () => ({ deleteAccount: mocks.del }));

const { DeleteAccount } = await import("./delete-account");

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  mocks.del.mockReset();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container.remove();
});

function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("Settings → Delete your account (7.2)", () => {
  it("sends DELETE and the password when Delete my account is pressed", async () => {
    mocks.del.mockResolvedValue({ error: "You have an order in progress." });
    await act(async () => {
      root = createRoot(container);
      root.render(<DeleteAccount proof={{ usesPassword: true, google: false, confirmedRecently: false }} />);
    });
    const press = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Delete my account")!;
    expect(press.className).toContain("btn--live");
    await act(async () => {
      type(container.querySelector("#delete-account-confirm") as HTMLInputElement, "DELETE");
      type(container.querySelector('input[name="current_password"]') as HTMLInputElement, "the-password");
    });
    await act(async () => {
      press.form!.requestSubmit(press);
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(mocks.del).toHaveBeenCalledOnce();
    const sent = mocks.del.mock.calls[0][1] as FormData;
    expect(sent.get("confirm")).toBe("DELETE");
    expect(sent.get("current_password")).toBe("the-password");
    expect(container.textContent).toContain("You have an order in progress.");
  });

  it("says it couldn't check for an earlier request, and still offers the delete", async () => {
    await act(async () => {
      root = createRoot(container);
      root.render(<DeleteAccount proof={{ usesPassword: true, google: false, confirmedRecently: false }} statusUnknown />);
    });
    expect(container.textContent).toContain("We couldn't check for an earlier request");
    const press = [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Delete my account");
    expect(press?.disabled).toBe(false);
  });
});
