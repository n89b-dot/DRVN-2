import { PassThrough } from "node:stream";
import { JSDOM } from "jsdom";
import { renderToPipeableStream, renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";
import type { ShellCounts } from "./streamed-shell-counts";

vi.mock("next/navigation", () => ({ usePathname: () => "/home" }));
vi.mock("./livesheet-bar", () => ({ LivesheetBar: ({ unreadCount = 0, cartCount = 0 }: ShellCounts) => <nav data-unread={unreadCount} data-cart={cartCount}>Navigation</nav> }));

it("streams primary content and navigation before badges, then delivers the counts", async () => {
  let release!: (value: ShellCounts) => void;
  const counts = new Promise<ShellCounts>(resolve => { release = resolve; });
  const output = new PassThrough();
  let html = "";
  let firstChunk!: () => void;
  const ready = new Promise<void>(resolve => { firstChunk = resolve; });
  output.on("data", chunk => { html += chunk.toString(); firstChunk(); });
  const done = new Promise<void>((resolve, reject) => { output.on("end", resolve); output.on("error", reject); });
  const errors: unknown[] = [];
  const stream = renderToPipeableStream(
    <AppShell signedIn initialNight={false} initialRailOpen cartCount={2} counts={counts}>
      <h1>Primary page content</h1>
    </AppShell>,
    { onShellReady() { stream.pipe(output); }, onError(error) { errors.push(error); } }
  );
  try {
    await ready;
    expect(html).toContain("Primary page content");
    expect(html).toContain('data-cart="2"');
    expect(html).not.toContain("3 needing your attention");
    release({ cartCount: 2, unreadCount: 4, offersCount: 3, messagesCount: 2 });
    await done;
    expect(html).toContain("3 needing your attention");
    expect(html).toContain('data-unread="4"');
    // N-5: a count, not a dot — a buyer waiting on one answer and a seller
    // with nine threads open are different situations.
    expect(html).toContain("2 conversations with unread messages");
    expect(errors).toEqual([]);
  } finally { stream.abort(); }
});

/**
 * PRD 2026-12 N-1 and N-4: the rail and the bottom bar a signed-in member
 * gets. No Explore, and the agent has no row or tab: it is opened from the
 * Selling page.
 */
it("draws a rail and a bottom bar with no Explore and no Agent", () => {
  const host = new JSDOM(
    renderToStaticMarkup(
      <AppShell signedIn initialNight={false} initialRailOpen messagesCount={2}>
        <h1>Page</h1>
      </AppShell>,
    ),
  ).window.document;
  const top = [...host.querySelectorAll(".rail__rows > .railrow:not(.railrow--child)")].map(
    (row) => row.querySelector(".railrow__label")?.textContent,
  );
  // The Marketplace is named Search in the menus (N-1, N-7).
  expect(top).toEqual(["Home", "Search", "Garage", "Selling", "Messages", "Profile", "Settings"]);
  expect(host.querySelector('.rail a[href="/marketplace"] .railrow__label')?.textContent).toBe("Search");
  expect([...host.querySelectorAll(".bnav__label")].map((el) => el.textContent)).toEqual([
    "Home",
    "Search",
    "List a part",
    "Garage",
    "Messages",
  ]);
  const hrefs = [...host.querySelectorAll(".rail a, .bnav a")].map((a) => a.getAttribute("href"));
  expect(hrefs.join(" ")).not.toMatch(/\/(explore|agent)/);
  // N-3: List a part is the shell's one filled action.
  expect(host.querySelector(".rail__cta")?.className).toContain("btn--live");
  // N-4: the unread count the shell was handed reaches the bar's Messages dot.
  expect(host.querySelector('.bnav a[href="/messages"] .railrow__dot')).not.toBeNull();
});

/** Walk-through 12: on a computer Sign out was only on the Settings page. */
it("the menu's foot signs out on a computer, under who is signed in", () => {
  const host = new JSDOM(
    renderToStaticMarkup(
      <AppShell signedIn initialNight={false} initialRailOpen me={{ name: "Kaito", avatarUrl: null }}>
        <h1>Page</h1>
      </AppShell>,
    ),
  ).window.document;
  const foot = host.querySelector(".rail__foot")!;
  const form = foot.querySelector("form")!;
  expect(form.getAttribute("action")).toBe("/logout");
  expect(form.getAttribute("method")).toBe("post");
  expect(form.querySelector('button[type="submit"]')?.textContent).toBe("Sign out");
  // After the member's name, before List a part.
  const order = [...foot.children].map((el) => el.className || el.tagName.toLowerCase());
  expect(order).toEqual(["rail__me", "form", expect.stringContaining("rail__cta")]);
});
