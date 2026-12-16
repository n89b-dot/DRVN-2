// @vitest-environment jsdom
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A like asked for from a card while signed out finishes on the part page
// (`?action=like`). The like's own save refreshes the page without `action`,
// so the page draws ResumeLike whatever the address says and tells it
// whether to act (`resume`). Here: the like, then the refreshed page.
const toggleLike = vi.fn(async () => ({ liked: true }));
vi.mock("./actions", () => ({ toggleLike, toggleFollow: vi.fn(), toggleSave: vi.fn() }));

const { ResumeLike } = await import("./buttons");

const PATH = "/listings/p1?from=%2Fmarketplace";
let host: HTMLDivElement;
let root: Root;

function draw(resume: boolean) {
  root.render(
    <StrictMode>
      <ResumeLike targetId="p1" path={PATH} resume={resume} isLoggedIn itemLabel="Akrapovič titanium exhaust" />
    </StrictMode>,
  );
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.history.replaceState(null, "", `${PATH}&action=like`);
  toggleLike.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("ResumeLike on the part page", () => {
  it("keeps its message when the page is drawn again without action=like, and likes once", async () => {
    await act(async () => draw(true));
    expect(host.textContent).toContain("You liked Akrapovič titanium exhaust.");
    // The intent is consumed from the address.
    expect(new URL(window.location.href).searchParams.get("action")).toBeNull();

    // The refreshed page: the same piece, now told not to resume.
    await act(async () => draw(false));
    expect(host.textContent).toContain("You liked Akrapovič titanium exhaust.");
    expect(toggleLike).toHaveBeenCalledTimes(1);
    expect(toggleLike).toHaveBeenCalledWith("listing", "p1", PATH, true);
  });

  it("says nothing and likes nothing when the page was not opened to resume a like", async () => {
    window.history.replaceState(null, "", PATH);
    await act(async () => draw(false));
    await act(async () => draw(false));
    expect(host.textContent).toBe("");
    expect(toggleLike).not.toHaveBeenCalled();
  });
});
