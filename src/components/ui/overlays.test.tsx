// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BottomSheet } from "./bottom-sheet";
import { Dialog, DialogPanel, DialogTitle } from "./dialog";
import { FinderRefineSheet } from "./finder-refine-sheet";

/**
 * Dialogs and sheets (DESIGN.md): a dialog opens in the centre and has one
 * Close, in its corner; a sheet rises from the bottom under its name and a
 * round × that closes it.
 */

const ROOT = process.cwd();
const sheets = readFileSync(join(ROOT, "src", "app", "styles", "05-sheets-detail.css"), "utf8");
const rule = (selector: string) =>
  sheets.match(new RegExp(`\\n\\s*${selector.replace(/[.>]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith(".tsx") && !name.includes(".test.") ? [path] : [];
  });
}

let host: HTMLDivElement;
let root: Root | null = null;
/** What the page's width answers: below the sheet's breakpoint, or not. */
let narrow = true;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no modal dialogs; the shared Dialog opens through showModal().
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  narrow = true;
  window.matchMedia = vi.fn((query: string) => ({
    matches: narrow,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

function draw(node: React.ReactNode) {
  act(() => {
    root ??= createRoot(host);
    root.render(node);
  });
}
const names = (within: Element) => [...within.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? b.textContent);

describe("a dialog opens in the centre", () => {
  it("unless it is told to sit at the foot of the screen", () => {
    draw(
      <Dialog open onClose={() => {}} label="Make an offer">
        <DialogPanel>
          <DialogTitle>Make an offer</DialogTitle>
        </DialogPanel>
      </Dialog>,
    );
    expect(host.querySelector("dialog")!.className).toContain("sheetwrap--center");

    draw(
      <Dialog open onClose={() => {}} label="Make an offer" align="end">
        <DialogPanel>
          <DialogTitle>Make an offer</DialogTitle>
        </DialogPanel>
      </Dialog>,
    );
    expect(host.querySelector("dialog")!.className).not.toContain("sheetwrap--center");
  });

  it("has one Close, the one in its corner", () => {
    const onClose = vi.fn();
    draw(
      <Dialog open onClose={onClose} label="Make an offer">
        <DialogPanel>
          <DialogTitle>Make an offer</DialogTitle>
        </DialogPanel>
      </Dialog>,
    );
    expect(names(host)).toEqual(["Close Make an offer"]);
    act(() => host.querySelector<HTMLButtonElement>(".dialogbox__close")!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  /**
   * A long form (an offer, a report) on a 320 by 568 screen. The dialog
   * element fills the screen and is the scroller (a modal dialog's own
   * `overflow: auto`; nothing here turns it off). The panel is centred by
   * auto margins, never by alignment, so one taller than the screen starts
   * at the top, with its title and Close on screen, and scrolls to its last
   * button. Measured in Chromium and WebKit on these rules: 280px wide,
   * top at 0, the last button reached.
   */
  it("still fits a small phone: 40px narrower than the screen, centred by margins so a tall one starts at the top and scrolls", () => {
    expect(rule(".sheet")).toMatch(/width:\s*min\(480px,\s*calc\(100vw - 40px\)\)/);
    expect(rule(".sheetwrap--center > .dialogbox")).toMatch(/margin-block:\s*auto/);
    expect(rule(".dialogbox")).toMatch(/margin-top:\s*auto/);
    for (const selector of [".sheetwrap", ".dialogbox", ".sheet"]) {
      expect(rule(selector), `${selector} never clips or fixes a height`).not.toMatch(/overflow:\s*hidden|max-height|[^-]height:/);
    }
    draw(
      <Dialog open onClose={() => {}} label="Report this part">
        <DialogPanel>
          <DialogTitle>Report this part</DialogTitle>
        </DialogPanel>
      </Dialog>,
    );
    const style = host.querySelector("dialog")!.style;
    expect([style.width, style.height, style.maxHeight]).toEqual(["100%", "100%", "none"]);
    expect(style.overflow).toBe("");
  });
});

describe("a sheet has its name and an × at the top", () => {
  it("the × is named Close, is 40px, and closes the sheet; nothing else is added to close it", () => {
    const onClose = vi.fn();
    draw(
      <BottomSheet open onClose={onClose} label="Choose a vehicle" title="Choose a vehicle">
        <p>Fields</p>
      </BottomSheet>,
    );
    const head = host.querySelector(".bsheet__head")!;
    expect(head.querySelector("h2")!.textContent).toBe("Choose a vehicle");
    // The head comes first in the sheet, above what it names.
    expect(host.querySelector(".bsheet__panel")!.firstElementChild).toBe(head);
    expect(names(host)).toEqual(["Close"]);
    expect(rule(".bsheet__x")).toMatch(/width:\s*var\(--touch\)/);
    expect(rule(".bsheet__x")).toMatch(/height:\s*var\(--touch\)/);
    expect(readFileSync(join(ROOT, "src", "app", "styles", "00-tokens-base.css"), "utf8")).toMatch(/--touch:\s*40px/);
    act(() => head.querySelector("button")!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("the Filters sheet's × throws the draft away, exactly as the scrim does", () => {
    const onDismiss = vi.fn();
    const onOpenChange = vi.fn();
    const sheet = (
      <FinderRefineSheet trigger={false} open onOpenChange={onOpenChange} onDismiss={onDismiss} inline="lg" actions={<button type="submit">Apply filters</button>}>
        <p>Fields</p>
      </FinderRefineSheet>
    );
    draw(sheet);
    expect(host.querySelector(".bsheet__head h2")!.textContent).toBe("Filters");
    expect(names(host)).toEqual(["Close", "Apply filters"]);

    act(() => host.querySelector<HTMLButtonElement>(".bsheet__x")!.click());
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    // The scrim: the same two things, in the same order.
    act(() => host.querySelector<HTMLElement>(".bsheet")!.click());
    expect(onDismiss).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("the head belongs to the sheet: laid out in the page's column, the fields have no × to close", () => {
    narrow = false;
    draw(
      <FinderRefineSheet trigger={false} open={false} inline="lg">
        <p>Fields</p>
      </FinderRefineSheet>,
    );
    expect(host.querySelector(".bsheet__head")).toBeNull();
    expect(host.textContent).toBe("Fields");
  });

  it("every sheet in the app names itself, and none closes by a word of its own", () => {
    const untitled: string[] = [];
    const worded: string[] = [];
    for (const file of sourceFiles(join(ROOT, "src"))) {
      const text = readFileSync(file, "utf8");
      const at = file.slice(ROOT.length + 1);
      // The opening tag, to the `>` that ends its line (an arrow's `>` does not).
      for (const [tag] of text.matchAll(/<BottomSheet\b[\s\S]*?>[ \t]*\n/g)) if (!/\btitle=/.test(tag)) untitled.push(at);
      if (/\bcloseLabel\b/.test(text)) worded.push(at);
    }
    expect(untitled).toEqual([]);
    expect(worded).toEqual([]);
  });
});
