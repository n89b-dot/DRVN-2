// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { ReaderTimeZone } = await import("./reader-time-zone");

/**
 * Walk-through 10: on the first page of a visit the server drew times in UTC
 * (it didn't know the reader's zone yet), and only the next page was right.
 * The member frame now draws its page again once the zone is told; on other
 * pages it is told without a redraw, so a member's first page starts in it.
 */
describe("the reader's time zone (walk-through 10)", () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let host: HTMLDivElement;
  let root: Root;
  const draw = async (element: React.ReactElement) => {
    await act(async () => root.render(element));
  };

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    document.cookie = "drvn-tz=; path=/; max-age=0";
    router.refresh.mockClear();
    host = document.createElement("div");
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));

  it("a member's page drawn before the server knew is drawn again, once", async () => {
    await draw(<ReaderTimeZone known={null} refresh />);
    expect(document.cookie).toContain(`drvn-tz=${encodeURIComponent(zone)}`);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // Drawn again with the zone known: nothing more.
    await draw(<ReaderTimeZone known={zone} refresh />);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("a page already in the reader's zone is left alone", async () => {
    await draw(<ReaderTimeZone known={zone} refresh />);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("any other page tells the server from the first look, with no redraw", async () => {
    await draw(<ReaderTimeZone />);
    expect(document.cookie).toContain(`drvn-tz=${encodeURIComponent(zone)}`);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("reads what this browser already told, so it writes only on a change", async () => {
    document.cookie = `drvn-tz=${encodeURIComponent(zone)}; path=/`;
    const write = vi.spyOn(document, "cookie", "set");
    await draw(<ReaderTimeZone />);
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});
