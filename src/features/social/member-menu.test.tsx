// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./block-actions", () => ({
  blockMember: vi.fn(async () => ({ ok: "Blocked. They won't be told." })),
  unblockMember: vi.fn(async () => ({})),
}));
vi.mock("@/features/moderation/actions", () => ({ fileReport: vi.fn(async () => null) }));

import { Icon, Menu } from "@/components/ui";
import { ReportButton } from "@/features/moderation/report-button";

import { BlockButton } from "./block-button";

/**
 * A member's More menu in Messages (6.4b): Report and Block are rows of a
 * Menu, each opening its own dialog with no trigger of its own, and the
 * dialog gives focus back to the More button when it closes.
 */

let host: HTMLDivElement;
let root: Root;
// jsdom has no modal dialogs; the shared Dialog opens through showModal().
let returnTo: Element | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    returnTo = document.activeElement;
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    (returnTo as HTMLElement | null)?.focus();
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function MemberMenu() {
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  return (
    <>
      <Menu
        label="More about Kaito"
        opener={<Icon name="more" />}
        round
        form="actions"
        items={[
          { key: "profile", label: "Profile", href: "/u/kaito" },
          { key: "report", label: "Report", onSelect: () => setReporting(true) },
          { key: "block", label: "Block", onSelect: () => setBlocking(true) },
        ]}
      />
      <ReportButton subjectType="user" subjectId="m1" subjectLabel="Kaito" isLoggedIn open={reporting} onOpenChange={setReporting} />
      <BlockButton memberId="m1" memberName="Kaito" open={blocking} onOpenChange={setBlocking} />
    </>
  );
}

const opener = () => host.querySelector<HTMLButtonElement>(".menu__opener")!;
const row = (label: string) => Array.from(host.querySelectorAll<HTMLElement>("[data-menu-row]")).find((r) => r.textContent === label)!;
const openDialog = () => host.querySelector<HTMLDialogElement>("dialog[open]");

describe("a member's More menu: Report and Block open their own dialogs (6.4b)", () => {
  it("draws no Report or Block trigger of its own, only the round More", () => {
    act(() => root.render(<MemberMenu />));
    expect(opener().className).toContain("menu__opener--round");
    expect(opener().getAttribute("aria-label")).toBe("More about Kaito");
    expect(host.textContent).not.toMatch(/Report|Block/);
    expect(openDialog()).toBeNull();
  });

  it("Report opens the report dialog, and closing it gives focus back to More", () => {
    act(() => root.render(<MemberMenu />));
    act(() => opener().click());
    act(() => row("Report").click());
    expect(openDialog()?.getAttribute("aria-label")).toBe("Report Kaito");
    const close = Array.from(openDialog()!.querySelectorAll("button")).find((b) => /close/i.test(b.getAttribute("aria-label") ?? b.textContent ?? ""));
    act(() => (close ? close.click() : openDialog()!.dispatchEvent(new Event("cancel"))));
    expect(document.activeElement).toBe(opener());
  });

  it("Block asks once in a dialog; Cancel closes it and gives focus back to More", () => {
    act(() => root.render(<MemberMenu />));
    act(() => opener().click());
    act(() => row("Block").click());
    const dialog = openDialog()!;
    expect(dialog.getAttribute("aria-label")).toBe("Block Kaito");
    expect(dialog.textContent).toContain("They won't be told.");
    const buttons = Array.from(dialog.querySelectorAll("button")).map((b) => b.textContent);
    expect(buttons).toEqual(expect.arrayContaining(["Cancel", "Block Kaito"]));
    act(() => Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Cancel")!.click());
    expect(openDialog()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it("once a block goes through, Done closes the dialog and gives focus back to More", async () => {
    act(() => root.render(<MemberMenu />));
    act(() => opener().click());
    act(() => row("Block").click());
    const dialog = openDialog()!;
    const form = dialog.querySelector("form")!;
    await act(async () => {
      form.requestSubmit();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(dialog.textContent).toContain("Blocked. They won't be told.");
    const buttons = Array.from(dialog.querySelectorAll("button"));
    expect(buttons.map((b) => b.textContent)).not.toEqual(expect.arrayContaining(["Cancel"]));
    const done = buttons.find((b) => b.textContent === "Done");
    expect(done, "a visible Done once it worked").toBeTruthy();
    // The dialog's own Close is there too.
    expect(buttons.some((b) => b.getAttribute("aria-label") === "Close Block Kaito")).toBe(true);
    act(() => done!.click());
    expect(openDialog()).toBeNull();
    expect(document.activeElement).toBe(opener());
  });
});
