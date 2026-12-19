// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ send: vi.fn(), refresh: vi.fn(), upload: vi.fn(), deleteStaged: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }), unstable_rethrow: () => {} }));
vi.mock("./message-actions", () => ({ sendThreadMessage: mocks.send }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: mocks.upload }));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: mocks.deleteStaged }));
vi.mock("@/lib/hooks/useHydrated", () => ({ useHydrated: () => true }));

const { ConversationComposer } = await import("./conversation-composer");
const { forgetDraftsForTest, keepOnlyDraftsOf } = await import("./conversation-drafts");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let previews = 0;
const revoked = vi.fn();
beforeEach(() => {
  URL.createObjectURL = () => `blob:preview-${++previews}`;
  URL.revokeObjectURL = revoked;
  forgetDraftsForTest();
  vi.clearAllMocks();
  mocks.send.mockReset();
  mocks.upload.mockReset();
  mocks.deleteStaged.mockResolvedValue(undefined);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

type Deal = { key: string; label: string };
const COILOVERS: Deal = { key: "order:o1", label: "Coilovers" };
const box = () => host.querySelector("textarea")!;
const picker = () => host.querySelector("select");
const pictures = () => [...host.querySelectorAll("img")].map((img) => img.getAttribute("src"));
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim() === name);

function draw({ me = "me", other = "kaito", deals = [COILOVERS], about = deals[0]?.key ?? null }: { me?: string; other?: string; deals?: Deal[]; about?: string | null } = {}) {
  act(() => root.render(<ConversationComposer key={`${me}:${other}`} meId={me} otherId={other} otherFirstName="Kaito" deals={deals} defaultDealKey={about} />));
}
/** The box goes, as when the conversation is opened from its peek. */
const leave = () => act(() => root.render(<div />));

function type(words: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(box(), words);
    box().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function choose(deal: string) {
  act(() => {
    picker()!.value = deal;
    picker()!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
async function attach(...names: string[]) {
  const files = names.map((name) => new File(["x"], name, { type: "image/jpeg" }));
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
  return files;
}
const click = (name: string) => act(async () => button(name)!.click());
const sent = (call: number) => Object.fromEntries((mocks.send.mock.calls[call][1] as FormData).entries());
const photo = (file: File) => ({ file, path: `me/kaito/${file.name}`, url: `https://x.test/${file.name}` });

/** An upload that waits to be answered. */
function heldUpload() {
  let answer!: (result: { uploaded: unknown[]; failed: unknown[] }) => void;
  mocks.upload.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
  return (result: { uploaded?: unknown[]; failed?: unknown[] }) => act(async () => answer({ uploaded: [], failed: [], ...result }));
}

describe("review finding 2: a reply being written is never thrown away", () => {
  it("keeps the draft when the box is drawn again (opened from the peek, or come back to)", () => {
    draw();
    type("Still got the top mounts?");
    leave();
    draw();
    expect(box().value).toBe("Still got the top mounts?");
  });

  it("drafts to two people are kept apart, each with its words, photo and deal", async () => {
    const kaito = { other: "kaito", deals: [COILOVERS, { key: "order:o2", label: "Wing" }], about: "order:o1" };
    const marisol = { other: "marisol", deals: [{ key: "offer:f1", label: "Seats" }, { key: "offer:f2", label: "Wheels" }], about: "offer:f1" };
    mocks.upload.mockImplementation(async ({ files }: { files: File[] }) => ({ uploaded: files.map(photo), failed: [] }));
    draw(kaito);
    choose("order:o2");
    type("About the wing");
    await attach("wing.jpg");
    const [wing] = pictures();
    leave();
    draw(marisol);
    expect(box().value).toBe("");
    choose("offer:f2");
    type("About the wheels");
    await attach("wheels.jpg");
    const [wheels] = pictures();
    expect(wheels).not.toBe(wing);

    leave();
    draw(kaito);
    expect([box().value, picker()!.value, pictures()]).toEqual(["About the wing", "order:o2", [wing]]);
    leave();
    draw(marisol);
    expect([box().value, picker()!.value, pictures()]).toEqual(["About the wheels", "offer:f2", [wheels]]);
  });

  it("sending clears the draft", async () => {
    mocks.send.mockResolvedValue({ ok: true });
    draw();
    type("Sent this one");
    await click("Send");
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(sent(0)).toMatchObject({ sender_id: "me", body: "Sent this one", order_id: "o1" });
    leave();
    draw();
    expect(box().value).toBe("");
  });
});

describe("second review, finding 12: photos finish uploading whichever box is drawn", () => {
  it("an upload begun in the peek completes in the full conversation", async () => {
    const answer = heldUpload();
    draw();
    const [file] = await attach("strut.jpg");
    leave();
    draw();
    type("Here it is");
    expect(button("Send")!.disabled).toBe(true);
    await answer({ uploaded: [photo(file)] });
    expect(button("Send")!.disabled).toBe(false);
    expect(box().value).toBe("Here it is");
    mocks.send.mockResolvedValue({ ok: "Sent." });
    await click("Send");
    expect(sent(0)).toMatchObject({ body: "Here it is", attachment: "me/kaito/strut.jpg" });
  });

  it("a photo removed while it uploads never comes back, and its file is let go", async () => {
    const answer = heldUpload();
    draw();
    const [file] = await attach("strut.jpg");
    type("Without the photo");
    leave();
    draw();
    await click("Remove photo");
    expect(revoked).toHaveBeenCalledTimes(1);
    await answer({ uploaded: [photo(file)] });
    expect(pictures()).toEqual([]);
    expect(mocks.deleteStaged).toHaveBeenCalledWith("https://x.test/strut.jpg");
    expect(revoked).toHaveBeenCalledTimes(1);
    expect(box().value).toBe("Without the photo");
  });

  it.each([
    ["refused", { failed: "strut.jpg is too large." }, "strut.jpg is too large."],
    ["lost", {}, "Photo upload failed."],
  ])("a %s upload says so in the new box and can be removed", async (_, outcome: { failed?: string }, said) => {
    const answer = heldUpload();
    draw();
    const [file] = await attach("strut.jpg");
    leave();
    draw();
    await answer(outcome.failed ? { failed: [{ file, reason: outcome.failed, retryable: false }] } : {});
    expect(host.textContent).toContain(said);
    await click("Remove photo");
    expect(pictures()).toEqual([]);
    // It fades out, then goes.
    await vi.waitFor(() => expect(host.textContent).not.toContain(said));
  });
});

describe("second review, finding 14: a reply stays about the deal it was written about", () => {
  it.each([
    ["order", "order:a", "order_id"],
    ["offer", "offer:a", "offer_id"],
    ["listing enquiry", "listing:a", "listing_id"],
  ])("a restored reply keeps its original About selection (%s)", async (_, chosen, field) => {
    const B = { key: "order:b", label: "Default" };
    const A = { key: chosen, label: "Picked" };
    draw({ deals: [A, B], about: B.key });
    choose(A.key);
    type("About A");
    leave();
    draw({ deals: [A, B], about: B.key });
    expect(picker()!.value).toBe(A.key);

    // A is gone the next time: the words stay, and nothing is picked for them.
    leave();
    draw({ deals: [B], about: B.key });
    expect(box().value).toBe("About A");
    expect(picker()!.value).toBe("");
    expect(host.textContent).toContain("Choose what this reply is about");
    expect(button("Send")!.disabled).toBe(true);

    leave();
    draw({ deals: [A, B], about: B.key });
    mocks.send.mockResolvedValue({ ok: "Sent." });
    await click("Send");
    expect(sent(0)).toMatchObject({ body: "About A", [field]: "a" });
  });

  it("a live refresh that changes the default leaves the reply being written alone", () => {
    const deals = [COILOVERS, { key: "order:o2", label: "Wing" }];
    draw({ deals, about: "order:o1" });
    type("About the coilovers");
    draw({ deals, about: "order:o2" });
    expect(picker()!.value).toBe("order:o1");
    // An empty box follows the new default.
    type("");
    act(() => root.render(<div />));
    draw({ deals, about: "order:o2" });
    expect(picker()!.value).toBe("order:o2");
  });
});

describe("second review, finding 13: a send whose answer was lost is sent again, not twice", () => {
  const deals = [COILOVERS, { key: "order:o2", label: "Wing" }];

  it("retries the very same message after the conversation is opened from its peek", async () => {
    mocks.send.mockRejectedValueOnce(new Error("network"));
    draw({ deals, about: "order:o1" });
    choose("order:o2");
    type("Did this arrive?");
    await click("Send");
    leave();
    draw({ deals, about: "order:o1" });
    expect(box().value).toBe("Did this arrive?");
    expect(box().readOnly).toBe(true);
    expect(button("Send")!.disabled).toBe(true);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Your draft is still here");

    // A refusal now doesn't say what became of the first attempt.
    mocks.send.mockResolvedValueOnce({ error: "Too many messages." });
    await click("Retry sending");
    expect(host.textContent).toContain("Too many messages.");
    expect(button("Retry sending")).toBeDefined();

    mocks.send.mockResolvedValueOnce({ ok: "Sent." });
    await click("Retry sending");
    expect(sent(1)).toEqual(sent(0));
    expect(sent(2)).toEqual(sent(0));
    expect(sent(0)).toMatchObject({ order_id: "o2", body: "Did this arrive?" });
    expect(box().value).toBe("");
    expect(box().readOnly).toBe(false);
  });

  it.each(["Retry sending", "Discard reply"])("%s still works once the only deal is gone (the seller paused the part)", async (press) => {
    const enquiry = { key: "listing:l1", label: "Coilovers" };
    mocks.send.mockResolvedValueOnce({ error: "Couldn't confirm.", unconfirmed: true }).mockResolvedValue({ ok: "Sent." });
    draw({ deals: [enquiry] });
    type("Did this arrive?");
    await click("Send");
    draw({ deals: [], about: null });
    expect(box().value).toBe("Did this arrive?");
    expect(box().readOnly).toBe(true);
    expect(button("Send")!.disabled).toBe(true);
    await click(press);
    expect(mocks.send).toHaveBeenCalledTimes(press === "Retry sending" ? 2 : 1);
    if (press === "Retry sending") expect(sent(1)).toEqual(sent(0));
    // Let go of, or sent: there is nothing to write about here any more.
    expect(host.querySelector("textarea")).toBeNull();
    expect(host.textContent).toContain("There isn't one open to reply to.");
  });

  it("while one box is sending, the next one can't send it too", async () => {
    let answer!: (state: object) => void;
    mocks.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    draw();
    type("Once");
    await click("Send");
    leave();
    draw();
    expect(button("Retry sending")).toBeUndefined();
    act(() => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(mocks.send).toHaveBeenCalledTimes(1);
    await act(async () => answer({ ok: "Sent." }));
    expect(box().value).toBe("");
  });

  it("a discarded reply is gone, and the next one is a new message", async () => {
    mocks.send.mockResolvedValueOnce({ error: "Couldn't confirm.", unconfirmed: true }).mockResolvedValue({ ok: "Sent." });
    draw();
    type("First");
    await click("Send");
    await click("Discard reply");
    expect(box().value).toBe("");
    type("Second");
    await click("Send");
    expect(sent(1).message_id).not.toBe(sent(0).message_id);
  });

  it("a refused message was never sent: it can be changed and sent afresh", async () => {
    mocks.send.mockResolvedValueOnce({ error: "Keep it under 4000 characters." }).mockResolvedValue({ ok: "Sent." });
    draw();
    type("Too long");
    await click("Send");
    expect(host.textContent).toContain("Keep it under 4000 characters.");
    expect(button("Retry sending")).toBeUndefined();
    type("Shorter");
    await click("Send");
    expect(sent(1)).toMatchObject({ body: "Shorter" });
  });

  it("a late answer to a reply that is gone never clears a newer one", async () => {
    let answer!: (state: object) => void;
    mocks.send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    draw();
    type("Old");
    await click("Send");
    act(() => keepOnlyDraftsOf("someone-else"));
    type("New");
    await act(async () => answer({ ok: "Sent." }));
    expect(box().value).toBe("New");
  });
});
