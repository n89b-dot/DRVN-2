// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The drag grid loads dnd-kit on demand; plain boxes stand in for it here,
// and a drop is the grid's `onReorder` called with the new order.
const dropped = vi.hoisted(() => ({ reorder: null as ((ids: string[]) => void) | null }));
vi.mock("./sortable-grid", () => ({
  SortableGrid: ({ children, className, onReorder }: { children: ReactNode; className?: string; onReorder: (ids: string[]) => void }) => {
    dropped.reorder = onReorder;
    return <ul className={className}>{children}</ul>;
  },
  SortableItem: ({ children, className, label }: { children: ReactNode; className?: string; label?: string }) => (
    <li className={className} aria-label={label}>
      {children}
    </li>
  ),
}));

const { EditablePhotos, movePhoto } = await import("./editable-photos");

/**
 * The cover photo pattern (Neil's ruling of 26 December 2026): the first
 * photo is the cover and says so, a photo is dragged to reorder it, and each
 * photo has one control, a menu that makes the same moves.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const onReorder = vi.fn();
const onDescribe = vi.fn();
const onDelete = vi.fn();
const onFrameCover = vi.fn();

const photo = (id: string) => ({ id, url: `https://img.test/${id}.jpg`, alt: `The ${id} photo` });
const THREE = [photo("a"), photo("b"), photo("c")];

function draw(photos = THREE, more: Partial<Parameters<typeof EditablePhotos>[0]> = {}) {
  act(() => root.render(<EditablePhotos photos={photos} onReorder={onReorder} onDescribe={onDescribe} onDelete={onDelete} {...more} />));
}
const tiles = () => [...host.querySelectorAll<HTMLElement>('li[aria-label^="Photo "]')];
const more = (n: number) => tiles()[n - 1].querySelector<HTMLButtonElement>(".menu__opener")!;
/** Opens a photo's menu and reads its rows. */
function menu(n: number) {
  act(() => more(n).click());
  return [...host.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}
const rows = (n: number) => {
  const said = menu(n).map((row) => row.textContent);
  act(() => more(n).click());
  return said;
};
function choose(n: number, label: string) {
  const row = menu(n).find((item) => item.textContent === label)!;
  act(() => row.click());
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  for (const spy of [onReorder, onDescribe, onDelete, onFrameCover]) spy.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the cover photo pattern: the first photo is the cover", () => {
  it("writes Cover on the first photo and on no other", () => {
    draw();
    expect(tiles().map((tile) => tile.querySelector(".thumb__tag")?.textContent ?? null)).toEqual(["Cover", null, null]);
  });

  it("says the rule in one line under the photos, and not when there are none", () => {
    draw();
    expect(host.querySelector(".field__hint")!.textContent).toBe("Drag to reorder. The first photo is the cover.");
    expect(host.querySelector("ul")!.nextElementSibling).toBe(host.querySelector(".field__hint"));
    draw([]);
    expect(host.querySelector(".field__hint")).toBeNull();
  });

  it("hands a drop's new order to the caller", () => {
    draw();
    act(() => dropped.reorder!(["b", "a", "c"]));
    expect(onReorder).toHaveBeenCalledWith(["b", "a", "c"]);
  });
});

describe("the cover photo pattern: one control on each photo, its menu", () => {
  it("puts one button on each photo, a round More named for the photo", () => {
    draw();
    for (const tile of tiles()) expect(tile.querySelectorAll("button")).toHaveLength(1);
    expect(tiles().map((tile) => tile.querySelector("button")!.getAttribute("aria-label"))).toEqual([
      "More for photo 1, the cover",
      "More for photo 2",
      "More for photo 3",
    ]);
    expect(more(1).className).toContain("menu__opener--round");
    expect(more(1).getAttribute("aria-haspopup")).toBe("menu");
  });

  it("has none of the five buttons a photo used to carry", () => {
    draw();
    const names = [...host.querySelectorAll("button")].map((button) => button.getAttribute("aria-label") ?? "");
    for (const old of [/^Move photo \d+ (earlier|later)$/, /as cover$/, /is the cover$/, /^Describe photo/, /^Edit description/, /^Remove photo/, /^Delete photo/]) {
      expect(names.filter((name) => old.test(name))).toEqual([]);
    }
    expect(host.textContent).not.toMatch(/[★✎✕←→↑↓]/);
    expect(host.querySelector(".thumb__x")).toBeNull();
  });

  it("offers each row only where it applies, in the one order", () => {
    draw();
    expect(rows(1)).toEqual(["Move later", "Describe this photo", "Delete"]);
    expect(rows(2)).toEqual(["Make cover", "Move earlier", "Move later", "Describe this photo", "Delete"]);
    expect(rows(3)).toEqual(["Make cover", "Move earlier", "Describe this photo", "Delete"]);
  });

  it("offers nothing to move when there is one photo", () => {
    draw([photo("a")]);
    expect(rows(1)).toEqual(["Describe this photo", "Delete"]);
  });

  it("Make cover moves the photo to first", () => {
    draw();
    choose(3, "Make cover");
    expect(onReorder).toHaveBeenCalledWith(["c", "a", "b"]);
  });

  it("Move earlier and Move later swap the photo with its neighbour", () => {
    draw();
    choose(3, "Move earlier");
    expect(onReorder).toHaveBeenLastCalledWith(["a", "c", "b"]);
    choose(1, "Move later");
    expect(onReorder).toHaveBeenLastCalledWith(["b", "a", "c"]);
  });

  it("Describe this photo and Delete name the photo to the caller", () => {
    draw();
    choose(2, "Describe this photo");
    expect(onDescribe).toHaveBeenCalledWith("b");
    choose(2, "Delete");
    expect(onDelete).toHaveBeenCalledWith("b");
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("a car's Frame the cover is in the cover photo's menu, and no other", () => {
    draw(THREE, { onFrameCover });
    expect(rows(1)).toEqual(["Frame the cover", "Move later", "Describe this photo", "Delete"]);
    expect(rows(2)).not.toContain("Frame the cover");
    choose(1, "Frame the cover");
    expect(onFrameCover).toHaveBeenCalledTimes(1);
  });

  it("while a save or an upload is under way, nothing can be moved or deleted", () => {
    draw(THREE, { busy: true });
    expect(rows(1)).toEqual(["Describe this photo"]);
    expect(rows(2)).toEqual(["Describe this photo"]);
  });
});

describe("the cover photo pattern: the two shapes of a photo's place", () => {
  it("a part's photo is the tile itself, the cover drawn large", () => {
    draw(THREE, { coverLarge: true });
    expect(host.querySelector("ul")!.className).toBe("thumbs thumbs--edit thumbs--cover");
    expect(tiles()[0].className).toBe("thumb");
    expect(tiles()[0].querySelector("img")!.getAttribute("alt")).toBe("The a photo");
  });

  it("a car's photo has a cell under it, outside the photograph", () => {
    draw(THREE, { below: (shown) => (shown.id === "b" ? <p data-under>Under {shown.id}</p> : null) });
    expect(host.querySelector("ul")!.className).toBe("thumbs thumbs--edit");
    const under = host.querySelector("[data-under]")!;
    expect(under.textContent).toBe("Under b");
    expect(under.closest("li")).toBe(tiles()[1]);
    expect(under.closest(".thumb")).toBeNull();
    // The label and the menu are on the photograph.
    expect(tiles()[0].querySelector(".thumb .thumb__tag")!.textContent).toBe("Cover");
    expect(tiles()[1].querySelector(".thumb .menu__opener")).not.toBeNull();
  });

  it("draws what it is given after the photos, in the same grid", () => {
    draw(THREE, { children: <li data-queued>Uploading…</li> });
    expect(host.querySelector("ul")!.lastElementChild!.hasAttribute("data-queued")).toBe(true);
  });
});

describe("movePhoto", () => {
  it("moves one id and keeps the rest in order", () => {
    expect(movePhoto(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(movePhoto(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
  });

  it("leaves the order alone for a move that goes nowhere", () => {
    const ids = ["a", "b"];
    expect(movePhoto(ids, 0, 0)).toBe(ids);
    expect(movePhoto(ids, 0, 2)).toBe(ids);
    expect(movePhoto(ids, -1, 0)).toBe(ids);
  });
});
