// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Report, signed out: the one sign-in dialog, never a jump to the login
 * page. Back and signed in, the report is open to fill in. A report is
 * never sent for the visitor.
 */

const fileReport = vi.fn();
vi.mock("./actions", () => ({ fileReport }));
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
  unstable_rethrow: () => {},
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { ReportButton } = await import("./report-button");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PATH = "/u/kaito";
let host: HTMLDivElement;
let root: Root;

/** `path: null` draws it the way a page that names no path does. */
function draw({ signedIn, resume = false, path = PATH }: { signedIn: boolean; resume?: boolean; path?: string | null }) {
  act(() =>
    root.render(
      <ReportButton subjectType="user" subjectId="m1" subjectLabel="@kaito" triggerLabel="Report this member" isLoggedIn={signedIn} path={path ?? undefined} resume={resume} />,
    ),
  );
}
const openDialog = (label: string) => host.querySelector(`dialog[open][aria-label="${label}"]`);
const trigger = () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Report this member")!;

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.history.replaceState(null, "", PATH);
  fileReport.mockClear();
  push.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Report asks a visitor to sign in the way every action does", () => {
  it("signed out, it opens the sign-in dialog and goes nowhere", () => {
    draw({ signedIn: false });
    act(() => trigger().click());
    expect(push).not.toHaveBeenCalled();
    const dialog = openDialog("Sign in to report this")!;
    expect(dialog.textContent).toContain("Account needed");
    const next = encodeURIComponent(`${PATH}?action=report`);
    expect([...dialog.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([`/login?next=${next}`, `/signup?next=${next}`]);
    expect(openDialog("Report @kaito")).toBeNull();
  });

  it("without a path, it comes back to the page the visitor is on", () => {
    window.history.replaceState(null, "", "/cars/2019-alfa-romeo-giulia");
    draw({ signedIn: false, path: null });
    act(() => trigger().click());
    const next = encodeURIComponent("/cars/2019-alfa-romeo-giulia?action=report");
    expect(openDialog("Sign in to report this")!.querySelector("a")!.getAttribute("href")).toBe(`/login?next=${next}`);
  });

  it("back and signed in, the report is open to fill in, and nothing was sent", () => {
    window.history.replaceState(null, "", `${PATH}?action=report`);
    draw({ signedIn: true, resume: true });
    const dialog = openDialog("Report @kaito")!;
    expect(dialog.querySelector("select")).not.toBeNull();
    expect(dialog.textContent).toContain("Send report");
    expect(fileReport).not.toHaveBeenCalled();
    // The action comes off the address, so a reload doesn't reopen it.
    expect(window.location.search).toBe("");
  });

  it("signed in without coming back from sign-in, the report opens only when pressed", () => {
    draw({ signedIn: true });
    expect(openDialog("Report @kaito")).toBeNull();
    act(() => trigger().click());
    expect(openDialog("Report @kaito")).not.toBeNull();
  });

  it("a link with ?action=report opens nothing for a visitor who is still signed out", () => {
    draw({ signedIn: false, resume: true });
    expect(host.querySelector("dialog[open]")).toBeNull();
  });
});
