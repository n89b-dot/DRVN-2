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
