// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ActionFooter } from "./action-footer";
import { Button } from "./button";
import { ResultNote } from "./result-note";

/** DESIGN.md, "Saying it worked". */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SRC = join(__dirname, "..", "..");

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function sources(dir: string): { name: string; source: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "examples" ? [] : sources(path);
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name)
      ? [{ name: relative(SRC, path), source: readFileSync(path, "utf8") }]
      : [];
  });
}

describe("staying on the page: a tick beside the button", () => {
  it("ResultNote says it worked as the green chip with a tick", () => {
    act(() => root.render(<ResultNote ok="Counter sent" />));
    const note = host.querySelector(".chip.chip--ok")!;
    expect(note.textContent).toBe("Counter sent");
    expect(note.querySelector("svg.tick")).not.toBeNull();
    expect(note.getAttribute("role")).toBe("status");
  });

  it("an ActionFooter's save row shows the same chip", () => {
    act(() => root.render(<ActionFooter status={{ kind: "ok", message: "Profile saved" }}><Button>Save</Button></ActionFooter>));
    const note = host.querySelector(".chip.chip--ok")!;
    expect(note.textContent).toBe("Profile saved");
    expect(note.querySelector("svg.tick")).not.toBeNull();
    expect(note.getAttribute("role")).toBe("status");
  });

  it("an error is red words, announced at once, with no tick", () => {
    act(() => root.render(<ResultNote error="That didn't save." />));
    const note = host.querySelector(".field__err")!;
    expect(note.getAttribute("role")).toBe("alert");
    expect(note.querySelector("svg")).toBeNull();
  });

  it("nothing outside the staff console raises a toast to say it worked", () => {
    const raised = sources(join(SRC, "app"))
      .concat(sources(join(SRC, "features")))
      .filter(({ name, source }) => !name.startsWith("app/(admin)/") && /<Toast\b/.test(source))
      .map(({ name }) => name);
    // The one toast left says a quick add to the cart failed, from a card
    // with no room for a line.
    expect(raised).toEqual(["features/commerce/quick-commerce.tsx"]);
  });
});

describe("a busy button keeps its fill", () => {
  it("loading says what it is doing, cannot be pressed twice, and is marked busy", () => {
    act(() => root.render(<Button variant="live" loading pendingLabel="Saving…">Save changes</Button>));
    const button = host.querySelector("button")!;
    expect(button.textContent).toBe("Saving…");
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.className).toBe("btn btn--live");
  });

  it("the stylesheet keeps a busy button at full strength and greys only one that is switched off", () => {
    const css = readFileSync(join(SRC, "app", "styles", "04-actions-rows.css"), "utf8");
    const busy = css.match(/\.btn\[aria-busy="true"\],\s*\.relbtn\[aria-busy="true"\]\s*\{([^}]*)\}/);
    expect(busy?.[1]).toMatch(/opacity:\s*1;/);
    // The grey of a switched-off black button never reaches a busy one.
    expect(css).toMatch(/\.btn--live:disabled:not\(\[aria-busy\]\)\s*\{[^}]*background:\s*var\(--canvas-2\)/);
    expect(css).not.toMatch(/\.btn--live:disabled\s*\{/);
  });

  it("no button is switched off to show it is working", () => {
    // `disabled={pending}` with the label swapped by hand turns the black
    // button grey. `loading` and `pendingLabel` are the one way.
    // (A button that waits on something else, an export being prepared,
    // is rightly off: its label follows that, not a press in flight.)
    const swapped = /<Button\b[^>]*\bdisabled=\{[^}]*\}[^>]*>\s*\{\s*\w+(?: && !?\w+)? \? "[^"]*…"/;
    const pages = sources(join(SRC, "app")).concat(sources(join(SRC, "features")), sources(join(SRC, "components")));
    expect(pages.filter(({ source }) => swapped.test(source)).map(({ name }) => name)).toEqual([]);
  });
});

describe("landing on another page: one line at the top of it", () => {
  const page = (name: string) => readFileSync(join(SRC, "app", name), "utf8");

  it("deleting a car lands on a Garage that says so, as deleting a listing does on My listings", () => {
    expect(page("(product)/garage/actions.ts")).toContain('href: "/garage?deleted=1"');
    expect(page("(product)/garage/page.tsx")).toMatch(/\{deleted && <Alert tone="ok" ico="✓" title="Car deleted"/);
    expect(page("(product)/sell/actions.ts")).toContain('redirect("/listings?deleted=1")');
    expect(page("(product)/listings/page.tsx")).toMatch(/<Alert tone="ok" ico="✓" title="Listing deleted"/);
  });

  it("every such line is the one component, an Alert in the ok tone with a tick", () => {
    for (const [name, title] of [
      ["(product)/listings/[id]/edit/page.tsx", "Draft saved"],
      ["(product)/orders/[id]/page.tsx", "Order placed"],
      ["(product)/orders/page.tsx", "Payment received"],
      ["(product)/payouts/page.tsx", "Payouts are set up"],
    ] as const) {
      expect(page(name), name).toContain(`<Alert tone="ok" ico="✓" title="${title}"`);
    }
  });
});
