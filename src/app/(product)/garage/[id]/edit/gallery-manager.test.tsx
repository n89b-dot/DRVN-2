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
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn(), uploadFailureMessage: () => "" }));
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
