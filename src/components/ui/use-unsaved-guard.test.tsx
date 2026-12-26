// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useUnsavedGuard } from "./use-unsaved-guard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

function Form({ unsaved }: { unsaved: boolean }) {
  useUnsavedGuard(unsaved);
  return null;
}

/** The browser's own prompt opens when a listener prevents `beforeunload`. */
function asksBeforeLeaving() {
  const leaving = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leaving);
  return leaving.defaultPrevented;
}

describe("leaving a form with changes not saved", () => {
  it("asks only while something is unsaved", () => {
    act(() => root.render(<Form unsaved={false} />));
    expect(asksBeforeLeaving()).toBe(false);
    act(() => root.render(<Form unsaved />));
    expect(asksBeforeLeaving()).toBe(true);
    // Saved: it stops asking.
    act(() => root.render(<Form unsaved={false} />));
    expect(asksBeforeLeaving()).toBe(false);
  });

  it("is one hook, used by Edit car and Edit listing and by nothing else", () => {
    const src = join(__dirname, "..", "..");
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return files(path);
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
      });
    const all = files(src).map((path) => ({ name: relative(src, path), source: readFileSync(path, "utf8") }));
    // A new listing keeps what was typed instead, and a short Settings form
    // does not ask: neither calls it.
    expect(all.filter(({ source }) => /useUnsavedGuard\(/.test(source) && !/export function useUnsavedGuard/.test(source)).map(({ name }) => name).sort()).toEqual([
      "app/(product)/garage/[id]/edit/car-editor.tsx",
      "app/(product)/garage/[id]/edit/mods-editor.tsx",
      "app/(product)/listings/[id]/edit/edit-listing-form.tsx",
    ]);
    // No second copy of the listener anywhere.
    expect(all.filter(({ source }) => /addEventListener\("beforeunload"/.test(source)).map(({ name }) => name)).toEqual(["components/ui/use-unsaved-guard.ts"]);
  });
});
