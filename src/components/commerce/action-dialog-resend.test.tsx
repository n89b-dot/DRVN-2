// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  unstable_rethrow: () => {},
}));

const { ActionDialog } = await import("./action-dialog");
type Action = (prev: import("./action-dialog").ActionDialogState, formData: FormData) => Promise<import("./action-dialog").ActionDialogState>;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  // jsdom has no modal dialogs: open and close are enough here.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const button = (words: string) =>
  Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.trim() === words) as HTMLButtonElement;

async function refundOnce(action: ReturnType<typeof vi.fn<Action>>) {
  act(() =>
    root.render(
      <ActionDialog
        action={action}
        title="Refund order"
        trigger="Refund"
        hidden={{ order_id: "order-1" }}
        fields={[{ kind: "amount", label: "Amount" }, { kind: "reason" }]}
        submitLabel="Refund"
      />,
    ),
  );
  act(() => button("Refund").click());
  host.querySelector<HTMLTextAreaElement>("textarea")!.value = "Part arrived damaged";
  const form = host.querySelector("form")!;
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  return form;
}

describe("ActionDialog: a command that ran is not offered again (MONEY)", () => {
  it("keeps Submit off through the beat before it closes, so a second refund can't go out", async () => {
    const action = vi.fn<Action>().mockResolvedValue({ ok: "Refunded $40.00." });
    const form = await refundOnce(action);
    expect(action).toHaveBeenCalledTimes(1);
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submit.disabled).toBe(true);
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("a bulk action left open with its failures can't be sent again with a new id", async () => {
    const action = vi.fn<Action>().mockResolvedValue({ ok: "2 reports actioned; 1 failed.", results: { done: 2, failed: [{ id: "report-3", error: "Already resolved." }] } });
    const form = await refundOnce(action);
    expect(host.textContent).toContain("1 could not be applied");
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("a refusal can be pressed again, with the same id", async () => {
    const action = vi.fn<Action>().mockResolvedValue({ error: "The payment is still settling." });
    const form = await refundOnce(action);
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(action).toHaveBeenCalledTimes(2);
    const ids = action.mock.calls.map(([, data]) => (data as FormData).get("request_id"));
    expect(ids[0]).toBe(ids[1]);
  });

  it("opened again, it is a new command", async () => {
    const action = vi.fn<Action>().mockResolvedValue({ ok: "Refunded $40.00." });
    await refundOnce(action);
    act(() => button("Refund").click());
    expect(host.querySelector<HTMLButtonElement>('form button[type="submit"]')!.disabled).toBe(false);
  });
});
