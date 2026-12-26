// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../actions", () => ({
  addCarImage: vi.fn(),
  deleteCarImage: vi.fn(),
  reorderCarImages: vi.fn(),
  setCoverFocal: vi.fn(async () => ({})),
  setCoverImage: vi.fn(),
  updateCarImageAlt: vi.fn(),
}));
// Each upload waits here until the test says how it went.
type Sent = { file: File; resolve: (result: unknown) => void };
const sent = vi.hoisted(() => [] as { file: File; resolve: (result: unknown) => void }[]);
vi.mock("@/lib/media-upload", () => ({
  uploadImages: vi.fn(
    ({ files }: { files: File[] }) => new Promise((resolve) => sent.push({ file: files[0], resolve })),
  ),
}));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn(async () => {}) }));
vi.mock("@/components/ui", async (importOriginal) => {
  const ui = await importOriginal<typeof import("@/components/ui")>();
  // The drag grid loads dnd-kit on demand; plain boxes stand in for it here.
  return {
    ...ui,
    SortableGrid: ({ children, className }: { children: ReactNode; className?: string }) => <ul className={className}>{children}</ul>,
    SortableItem: ({ children, className, label }: { children: ReactNode; className?: string; label?: string }) => (
      <li className={className} aria-label={label}>
        {children}
      </li>
    ),
  };
});

const { GalleryManager } = await import("./gallery-manager");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  sent.length = 0;
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`);
  URL.revokeObjectURL = vi.fn();
  // jsdom has no modal dialogs; the shared Dialog opens through showModal().
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const image = (n: number) => ({ id: `i${n}`, car_id: "c1", url: `https://img.test/${n}.jpg`, alt: `Photo ${n} of the car`, position: n, created_at: "2026-12-01T00:00:00Z" });

describe("a car's photos, being edited (round 9, 18)", () => {
  it("keeps the photograph clear: the cover word and every control sit in the row beneath it", () => {
    act(() =>
      root.render(
        <GalleryManager carId="c1" userId="u1" images={[image(1), image(2)] as never} coverImageUrl="https://img.test/1.jpg" />,
      ),
    );
    const items = [...host.querySelectorAll<HTMLElement>('li[aria-label^="Photo "]')];
    expect(items).toHaveLength(2);
    for (const item of items) {
      const photo = item.querySelector("img")!.closest(".thumb")!;
      expect(photo).not.toBe(item);
      expect(photo.querySelectorAll("button")).toHaveLength(0);
      expect(photo.textContent).toBe("");
      expect(item.querySelectorAll("button").length).toBeGreaterThanOrEqual(5);
    }
    expect(items[0].textContent).toContain("Cover");
  });

  it("writes a photo's description below the photo, not over it", () => {
    act(() => root.render(<GalleryManager carId="c1" userId="u1" images={[image(1)] as never} coverImageUrl={null} />));
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="Edit description for photo 1"]')!.click());
    const field = host.querySelector<HTMLInputElement>("input#alt-i1")!;
    expect(field.closest(".thumb")).toBeNull();
  });
});

describe("Frame the cover (round 9, 19)", () => {
  it("previews the cover in each shape it is really drawn in", () => {
    act(() => root.render(<GalleryManager carId="c1" userId="u1" images={[image(1)] as never} coverImageUrl="https://img.test/1.jpg" />));
    // It stands on its own beside the heading: the 40px press area (round 9, 31).
    expect([...host.querySelectorAll("button")].find((b) => b.textContent === "Frame the cover")!.className).toContain("jumplink--press");
    act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Frame the cover")!.click());
    const previews = document.querySelector('[aria-label="Framing previews"]');
    expect([...(previews?.querySelectorAll("figcaption") ?? [])].map((c) => c.textContent)).toEqual(["Car page", "Profile", "Garage", "Home"]);
  });
});

describe("framing the cover by keyboard (round 9, 29)", () => {
  it("moves the mark with the arrow keys, says where it is, and saves that point", async () => {
    const { setCoverFocal } = await import("../../actions");
    act(() => root.render(<GalleryManager carId="c1" userId="u1" images={[image(1)] as never} coverImageUrl="https://img.test/1.jpg" />));
    act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Frame the cover")!.click());
    const picker = document.querySelector<HTMLButtonElement>('[aria-label="Pick the focal point"]')!;
    const at = () => document.getElementById(picker.getAttribute("aria-describedby")!.split(" ")[1])!.textContent;
    expect(at()).toBe("Framed at 50% across, 50% down.");

    const key = (k: string, shiftKey = false) => act(() => picker.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true })));
    key("ArrowRight");
    key("ArrowRight");
    key("ArrowUp");
    key("ArrowDown", true);
    expect(at()).toBe("Framed at 60% across, 46% down.");

    // Enter or Space presses with no pointer: the mark stays where the keys put it.
    act(() => picker.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 })));
    expect(at()).toBe("Framed at 60% across, 46% down.");

    await act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Save framing")!.click());
    const sent = vi.mocked(setCoverFocal).mock.calls.at(-1)![0] as FormData;
    expect([sent.get("focal_x"), sent.get("focal_y")]).toEqual(["0.6", "0.46"]);
  });
});

describe("adding photos to a car, as on the sell form", () => {
  const photo = (name: string) => new File(["x"], name, { type: "image/jpeg" });
  const up = (call: Sent, url = `https://img.test/${call.file.name}`) =>
    call.resolve({ uploaded: [{ url, path: call.file.name, file: call.file }], failed: [] });
  const down = (call: Sent, reason: string, retryable = true) =>
    call.resolve({ uploaded: [], failed: [{ file: call.file, reason, retryable }] });
  const saved = (url: string, n: number) => ({ image: { ...image(n), url } });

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
  // The word on a photo that is on its way up (the cover's word sits under its photo, not on it).
  const tags = () => [...host.querySelectorAll(".thumb .thumb__tag")].map((tag) => tag.textContent);
  const alerts = () => [...host.querySelectorAll<HTMLElement>('[role="alert"]')];
  const added = () => host.querySelectorAll('li[aria-label^="Photo "]').length;
  const draw = (images: unknown[] = []) =>
    act(() => root.render(<GalleryManager carId="c1" userId="u1" images={images as never} coverImageUrl={null} />));

  it("says what it takes before a photo is chosen", () => {
    draw();
    expect(host.querySelector(".drop")!.textContent).toContain("Up to 48 photos. JPEG, PNG or WebP, 4 MB each. A larger photo is made smaller first.");
    draw([image(1)]);
    expect(host.querySelector(".drop")!.textContent).toContain("Up to 48 photos. JPEG, PNG or WebP, 4 MB each.");
  });

  it("shows each chosen photo at once, and adds each to the gallery as it lands", async () => {
    const { addCarImage } = await import("../../actions");
    vi.mocked(addCarImage).mockImplementation(async (_car, url) => saved(url, url.includes("a.jpg") ? 1 : 2) as never);
    draw();
    await choose(photo("a.jpg"), photo("b.jpg"));
    // Both are on the page before either is up.
    expect(tags()).toEqual(["Uploading…", "Uploading…"]);
    expect([...host.querySelectorAll(".thumb img")].map((img) => img.getAttribute("src"))).toEqual(["blob:preview-1", "blob:preview-2"]);
    expect(added()).toBe(0);

    // One is sent at a time, so they join the gallery in the order chosen
    // and the first chosen is the cover of an empty gallery.
    expect(sent.map((call) => call.file.name)).toEqual(["a.jpg"]);
    await settle(() => up(sent[0]));
    // a is in the gallery; b is on its way.
    expect(added()).toBe(1);
    expect(tags()).toEqual(["Uploading…"]);
    expect(sent.map((call) => call.file.name)).toEqual(["a.jpg", "b.jpg"]);
    await settle(() => up(sent[1]));
    expect(added()).toBe(2);
    expect(vi.mocked(addCarImage).mock.calls.map((call) => call[1])).toEqual(["https://img.test/a.jpg", "https://img.test/b.jpg"]);
    expect(tags()).toEqual([]);
    expect(alerts()).toEqual([]);
  });

  it("a photo that fails is its own failure, with its own Retry; the rest carry on", async () => {
    const { addCarImage } = await import("../../actions");
    vi.mocked(addCarImage).mockImplementation(async (_car, url) => saved(url, 1) as never);
    draw();
    await choose(photo("a.jpg"), photo("b.jpg"));
    await settle(() => down(sent[0], "a.jpg failed to upload — check your connection and retry."));
    await settle(() => up(sent[1]));
    expect(added()).toBe(1);
    expect(tags()).toEqual(["Failed"]);
    expect(alerts().map((alert) => alert.querySelector("span")!.textContent)).toEqual(["a.jpg failed to upload — check your connection and retry."]);
    expect([...alerts()[0].querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Retry", "Remove"]);

    // Retry sends that photo again, and only that photo.
    await act(async () => alerts()[0].querySelector("button")!.click());
    expect(sent).toHaveLength(3);
    expect(sent[2].file.name).toBe("a.jpg");
  });

  it("a photo that can't be used offers Remove, not Retry", async () => {
    draw();
    await choose(photo("a.jpg"));
    await settle(() => down(sent[0], "Photos only — notes.txt isn't an image.", false));
    expect([...alerts()[0].querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Remove"]);
    await act(async () => alerts()[0].querySelector("button")!.click());
    expect(alerts()).toEqual([]);
    expect(tags()).toEqual([]);
  });

  it("when the gallery save isn't confirmed, Retry saves the same upload again without sending it twice", async () => {
    const { addCarImage } = await import("../../actions");
    vi.mocked(addCarImage).mockReset();
    vi.mocked(addCarImage).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    vi.mocked(addCarImage).mockImplementationOnce(async (_car, url) => saved(url, 1) as never);
    draw();
    await choose(photo("a.jpg"));
    await settle(() => up(sent[0], "https://img.test/first.jpg"));
    expect(alerts()[0].textContent).toContain("Your photo uploaded, but the gallery save wasn't confirmed. Retry to finish adding it.");
    expect(added()).toBe(0);

    await settle(() => alerts()[0].querySelector("button")!.click());
    expect(sent).toHaveLength(1);
    expect(vi.mocked(addCarImage).mock.calls.map((call) => call[1])).toEqual(["https://img.test/first.jpg", "https://img.test/first.jpg"]);
    expect(added()).toBe(1);
    expect(alerts()).toEqual([]);
  });

  it("says what the save refused, under that photo", async () => {
    const { addCarImage } = await import("../../actions");
    vi.mocked(addCarImage).mockReset();
    vi.mocked(addCarImage).mockResolvedValueOnce({ error: "A gallery can hold up to 48 photos." } as never);
    draw();
    await choose(photo("a.jpg"));
    await settle(() => up(sent[0]));
    expect(alerts()[0].querySelector("span")!.textContent).toBe("A gallery can hold up to 48 photos.");
  });

  it("takes only as many as there is room for, and says so", async () => {
    draw(Array.from({ length: 47 }, (_, i) => image(i + 1)));
    await choose(photo("a.jpg"), photo("b.jpg"));
    expect(sent.map((call) => call.file.name)).toEqual(["a.jpg"]);
    expect(host.textContent).toContain("A car takes up to 48 photos.");
    // Full, counting the one on its way: nothing more can be added.
    expect(host.querySelector(".drop")).toBeNull();
  });
});
