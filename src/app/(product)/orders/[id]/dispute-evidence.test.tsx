// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Adding a photo to a dispute behaves as it does on the sell form (Neil's
 * rulings of 26 December 2026): the limits are said before a photo is
 * chosen, it can be dropped on, it shows at once while it uploads, and a
 * failure has its own Retry. It is still one photo at a time, each with
 * its note.
 */

type Sent = { file: File; options: Record<string, unknown>; resolve: (result: unknown) => void };
const sent = vi.hoisted(() => [] as Sent[]);
const addDisputeEvidence = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/features/commerce/actions", () => ({
  acceptRefund: vi.fn(),
  closeDispute: vi.fn(),
  addDisputeEvidence,
  escalateDispute: vi.fn(),
  offerRefund: vi.fn(),
}));
vi.mock("@/lib/media-upload", () => ({
  uploadImages: vi.fn(
    ({ files, ...options }: { files: File[] }) => new Promise((resolve) => sent.push({ file: files[0], options, resolve })),
  ),
}));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn(async () => {}) }));

const { DisputeEvidenceForm } = await import("./disputes");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  sent.length = 0;
  addDisputeEvidence.mockReset();
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`);
  URL.revokeObjectURL = vi.fn();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<DisputeEvidenceForm orderId="order-1" userId="buyer-1" />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const photo = (name: string) => new File(["x"], name, { type: "image/jpeg" });
async function choose(...files: File[]) {
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const settle = (fn: () => void) =>
  act(async () => {
    fn();
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
const up = (call: Sent) => call.resolve({ uploaded: [{ url: `evidence/${call.file.name}`, path: `buyer-1/order-1/${call.file.name}`, file: call.file }], failed: [] });
const zone = () => host.querySelector<HTMLElement>(".drop");

describe("adding a photo to a dispute", () => {
  it("says what it takes before a photo is chosen, on a zone a photo can be dropped on", () => {
    expect(zone()!.getAttribute("aria-label")).toBe("Add a photo — click to choose files, or drag them here");
    expect(zone()!.textContent).toContain("Up to 8 photos. JPEG, PNG or WebP, 10 MB each.");
    // Evidence is kept as taken: the line promises no shrinking.
    expect(zone()!.textContent).not.toContain("made smaller");
    expect(host.querySelector<HTMLInputElement>('input[type="file"]')!.multiple).toBe(false);
  });

  it("takes a dropped photo", async () => {
    const dropped = photo("scuff.jpg");
    await act(async () => {
      const drop = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(drop, "dataTransfer", { value: { files: [dropped] } });
      zone()!.dispatchEvent(drop);
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].file).toBe(dropped);
  });

  it("shows the photo at once while it uploads, as its original, to this order's own folder", async () => {
    await choose(photo("scuff.jpg"));
    expect(host.querySelector(".thumb img")!.getAttribute("src")).toBe("blob:preview-1");
    expect(host.querySelector(".thumb__tag")!.textContent).toBe("Uploading…");
    expect(zone()).toBeNull();
    expect(sent[0].options).toEqual({ bucket: "dispute-evidence", pathPrefix: "buyer-1/order-1", maxBytes: 10 * 1024 * 1024, normalize: false });
  });

  it("once it is up, asks what it shows and attaches it with its note", async () => {
    addDisputeEvidence.mockResolvedValue({ ok: "Photo attached." });
    await choose(photo("scuff.jpg"));
    await settle(() => up(sent[0]));
    expect(host.querySelector(".thumb__tag")).toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[name="url"]')!.value).toBe("buyer-1/order-1/scuff.jpg");
    host.querySelector<HTMLInputElement>('[aria-label="Evidence note"]')!.value = "The scuff on the lip";
    await settle(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Attach to the dispute")!.click());
    const form = addDisputeEvidence.mock.calls[0].at(-1) as FormData;
    expect([form.get("order_id"), form.get("url"), form.get("note")]).toEqual(["order-1", "buyer-1/order-1/scuff.jpg", "The scuff on the lip"]);
    // Attached: the next photo can follow.
    expect(zone()).not.toBeNull();
    expect(host.querySelector(".thumb")).toBeNull();
  });

  it("a failed photo says why, with its own Retry and Remove", async () => {
    await choose(photo("scuff.jpg"));
    await settle(() => sent[0].resolve({ uploaded: [], failed: [{ file: sent[0].file, reason: "scuff.jpg failed to upload — try again.", retryable: true }] }));
    expect(host.querySelector(".thumb__tag")!.textContent).toBe("Failed");
    const alert = host.querySelector<HTMLElement>('[role="alert"]')!;
    expect(alert.querySelector("span")!.textContent).toBe("scuff.jpg failed to upload — try again.");
    expect([...alert.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Retry", "Remove"]);

    await act(async () => alert.querySelector("button")!.click());
    expect(sent).toHaveLength(2);
    expect(host.querySelector(".thumb__tag")!.textContent).toBe("Uploading…");
  });

  it("Remove on a failed photo brings the zone back", async () => {
    await choose(photo("notes.txt"));
    await settle(() => sent[0].resolve({ uploaded: [], failed: [{ file: sent[0].file, reason: "Photos only — notes.txt isn't an image.", retryable: false }] }));
    const alert = host.querySelector<HTMLElement>('[role="alert"]')!;
    expect([...alert.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Remove"]);
    await act(async () => alert.querySelector("button")!.click());
    expect(zone()).not.toBeNull();
  });
});
