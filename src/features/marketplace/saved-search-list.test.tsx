// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const mocks = vi.hoisted(() => ({ setSavedSearchAlert: vi.fn(), deleteSavedSearch: vi.fn() }));
vi.mock("./saved-search-actions", () => ({ setSavedSearchAlert: mocks.setSavedSearchAlert, deleteSavedSearch: mocks.deleteSavedSearch }));
vi.mock("@/lib/hooks/useHydrated", () => ({ useHydrated: () => true }));

import type { SavedSearch } from "@/lib/database.types";

import { describeSearch, SavedSearchList } from "./saved-search-list";

const search = (over: Partial<SavedSearch>): SavedSearch =>
  ({ id: "s1", user_id: "u", name: "Coilovers for my 2003 BMW M3", params: { q: "coilovers", condition: "used", max: "2500", sort: "newest" }, alert: true, created_at: "2026-12-01T00:00:00Z", ...over }) as SavedSearch;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.clearAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = (ui: ReactNode) => act(() => root.render(ui));
const switchFor = () => host.querySelector<HTMLInputElement>('[role="switch"]')!;

describe("Saved searches (7.2d)", () => {
  it("says what a search narrows by, any condition and any price when unset", () => {
    expect(describeSearch({ condition: "used", max: "2500", sort: "newest" })).toBe("Used · up to $2,500 · newest first");
    expect(describeSearch({ q: "bbs" })).toBe("Any condition · any price");
    expect(describeSearch({ min: "500", max: "2500", sort: "price_asc" })).toBe("Any condition · $500–$2,500 · lowest price first");
  });

  it("each row has a Tell me switch and a More, no Alert me checkbox", () => {
    show(<SavedSearchList searches={[search({})]} />);
    expect(switchFor().checked).toBe(true);
    expect(switchFor().getAttribute("aria-label")).toBe("Tell me about new matches for Coilovers for my 2003 BMW M3");
    expect(host.querySelector('[aria-label="More for Coilovers for my 2003 BMW M3"]')).not.toBeNull();
    expect(host.textContent).not.toContain("Alert me");
    expect(host.textContent).toContain("Tell me");
    expect(host.textContent).toContain("Used · up to $2,500 · newest first");
  });

  it("puts the switch back and says so when the change doesn't save", async () => {
    mocks.setSavedSearchAlert.mockResolvedValue({ error: "Couldn't update alerts." });
    show(<SavedSearchList searches={[search({ alert: false })]} />);
    const tell = switchFor();
    await act(async () => {
      tell.click();
    });
    expect(mocks.setSavedSearchAlert).toHaveBeenCalledTimes(1);
    expect((mocks.setSavedSearchAlert.mock.calls[0][0] as FormData).get("alert")).toBe("on");
    expect(switchFor().checked).toBe(false);
    expect(host.textContent).toContain("the switch is back as it was");
  });
});
