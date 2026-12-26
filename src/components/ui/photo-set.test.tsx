// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MessageBubble } from "./messaging";
import { PhotoGrid, PhotoTile } from "./photo-grid";
import { PhotoSet } from "./photo-set";

/**
 * Enlarging a photo opens the viewer, everywhere (Neil's rulings of
 * 26 December 2026). A photo in a message, in dispute evidence and in
 * "photos at purchase" used to open the raw image in a new browser tab.
 */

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

const viewer = () => document.querySelector<HTMLDialogElement>("dialog[open]");
const openers = () => [...host.querySelectorAll<HTMLButtonElement>("button.photo-open")];

describe("a photo in a message", () => {
  const PHOTOS = ["https://img.test/a.jpg", "https://img.test/b.jpg", "https://img.test/c.jpg"];

  it("is a button over the photo, not a link to a new tab", () => {
    act(() => root.render(<MessageBubble photos={PHOTOS} photoAlt="Photo from Kaito" />));
    expect(host.querySelectorAll("a")).toHaveLength(0);
    expect(host.innerHTML).not.toContain("_blank");
    expect(openers().map((button) => button.getAttribute("aria-label"))).toEqual([
      "View full-screen — image 1 of 3, Photo from Kaito 1",
      "View full-screen — image 2 of 3, Photo from Kaito 2",
      "View full-screen — image 3 of 3, Photo from Kaito 3",
    ]);
    // The photo is drawn as it was: the same box, the same image.
    expect(host.querySelectorAll(".bubble__photos > .bubble__photo > img")).toHaveLength(3);
  });

  it("opens the viewer at that photo, with the message's photos as its set", () => {
    act(() => root.render(<MessageBubble photos={PHOTOS} photoAlt="Photo from Kaito" />));
    expect(viewer()).toBeNull();
    act(() => openers()[1].click());
    const dialog = viewer()!;
    expect(dialog.getAttribute("aria-label")).toBe("Photo from Kaito — full-screen gallery");
    expect(dialog.querySelector(".lightbox__img img")!.getAttribute("src")).toBe(PHOTOS[1]);
    expect(dialog.querySelector(".lightbox__count")!.textContent).toBe("2 / 3");

    // Its arrows step through the message's own photos, and wrap.
    act(() => dialog.querySelector<HTMLButtonElement>('[aria-label="Next photo"]')!.click());
    expect(dialog.querySelector(".lightbox__count")!.textContent).toBe("3 / 3");
    act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" })));
    expect(viewer()!.querySelector(".lightbox__img img")!.getAttribute("src")).toBe(PHOTOS[0]);
  });

  it("closes on Escape (the dialog's cancel) and from its Close button", () => {
    act(() => root.render(<MessageBubble photos={PHOTOS} />));
    act(() => openers()[0].click());
    act(() => {
      viewer()!.dispatchEvent(new Event("cancel", { cancelable: true }));
    });
    expect(viewer()).toBeNull();
    act(() => openers()[2].click());
    act(() => viewer()!.querySelector<HTMLButtonElement>(".dialogbox__close")!.click());
    expect(viewer()).toBeNull();
  });

  it("one photo has no arrows and no counter", () => {
    act(() => root.render(<MessageBubble photos={PHOTOS.slice(0, 1)} />));
    act(() => openers()[0].click());
    expect(viewer()!.querySelector(".lightbox__nav")).toBeNull();
    expect(viewer()!.querySelector(".lightbox__count")).toBeNull();
  });

  it("two messages are two sets", () => {
    act(() =>
      root.render(
        <>
          <MessageBubble photos={PHOTOS.slice(0, 2)} />
          <MessageBubble photos={PHOTOS.slice(2)} />
        </>,
      ),
    );
    expect(openers().map((button) => button.getAttribute("aria-label"))).toEqual([
      "View full-screen — image 1 of 2, Photo 1",
      "View full-screen — image 2 of 2, Photo 2",
      "View full-screen — image 1 of 1, Photo 1",
    ]);
  });
});

describe("evidence and photos at purchase (PhotoTile in a PhotoSet)", () => {
  const EVIDENCE = [
    { url: "https://img.test/e1.jpg", alt: "Kerb rash on the front left" },
    { url: "https://img.test/e2.jpg", alt: "The box it arrived in" },
  ];

  it("a tile opens the viewer over the page, with the set it belongs to", () => {
    act(() =>
      root.render(
        <PhotoSet images={EVIDENCE} label="Dispute evidence">
          <PhotoGrid>
            {EVIDENCE.map((photo, index) => (
              <PhotoTile key={photo.url} view={index}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt={photo.alt} />
              </PhotoTile>
            ))}
          </PhotoGrid>
        </PhotoSet>,
      ),
    );
    expect(host.querySelectorAll("a")).toHaveLength(0);
    expect(host.querySelectorAll(".thumbs > .thumb")).toHaveLength(2);
    act(() => openers()[1].click());
    expect(viewer()!.getAttribute("aria-label")).toBe("Dispute evidence — full-screen gallery");
    expect(viewer()!.querySelector(".lightbox__count")!.textContent).toBe("2 / 2");
    expect(viewer()!.querySelector(".lightbox__alt")!.textContent).toBe("The box it arrived in");
  });
});

describe("no photo opens in a new browser tab", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

  it("the shared photo pieces carry no new-tab link", () => {
    for (const file of ["src/components/ui/messaging.tsx", "src/components/ui/photo-grid.tsx", "src/components/ui/photo-set.tsx"]) {
      expect(read(file), file).not.toContain("_blank");
    }
  });

  it("the order pages draw evidence and photos at purchase as sets in the viewer", () => {
    const order = read("src/app/(product)/orders/[id]/page.tsx");
    expect(order.match(/<PhotoSet\b/g)).toHaveLength(2);
    expect(order).not.toMatch(/<PhotoTile[^>]*\bhref=/);
    const staff = read("src/app/(admin)/admin/orders/[id]/page.tsx");
    expect(staff.match(/<PhotoSet\b/g)).toHaveLength(1);
    expect(staff).not.toMatch(/<PhotoTile[^>]*\bhref=/);
  });
});
