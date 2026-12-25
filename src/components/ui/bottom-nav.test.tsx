// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { bottomNavItems } from "./app-shell";
import { BottomNav } from "./bottom-nav";

/**
 * PRD 2026-12 N-4: the bottom bar's items, signed in and signed out, as the
 * shell builds them and as BottomNav draws them.
 */
const render = (args: Parameters<typeof bottomNavItems>[0]) => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<BottomNav items={bottomNavItems(args)} />);
  return [...host.querySelectorAll<HTMLAnchorElement>("a.bnav__item")];
};
const label = (link: HTMLAnchorElement) => link.querySelector(".bnav__label")?.textContent;

describe("the bottom bar, signed in", () => {
  it("draws Home · Search · List a part · Garage · Messages (N-7)", () => {
    const links = render({ signedIn: true, pathname: "/home" });
    expect(links.map(label)).toEqual(["Home", "Search", "List a part", "Garage", "Messages"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/home", "/marketplace", "/sell", "/garage", "/messages"]);
  });

  it("fills List a part, in the centre, and nothing else", () => {
    const links = render({ signedIn: true, pathname: "/home" });
    const filled = links.filter((link) => link.classList.contains("bnav__item--primary"));
    expect(filled.map(label)).toEqual(["List a part"]);
    expect(links.indexOf(filled[0])).toBe(2);
  });

  it("draws icons only: each name is for a screen reader (N-7)", () => {
    const links = render({ signedIn: true, pathname: "/home" });
    expect(links.every((link) => link.querySelector(".bnav__label")?.classList.contains("sr-only"))).toBe(true);
  });

  it("marks the place you are on", () => {
    const links = render({ signedIn: true, pathname: "/garage" });
    const here = links.filter((link) => link.getAttribute("aria-current") === "page");
    expect(here.map(label)).toEqual(["Garage"]);
  });

  it("puts a dot on Messages when something is unread, and says what it means", () => {
    const links = render({ signedIn: true, pathname: "/home", messagesCount: 2 });
    const dotted = links.filter((link) => link.querySelector(".railrow__dot"));
    expect(dotted.map(label)).toEqual(["Messages"]);
    expect(dotted[0].getAttribute("aria-label")).toBe("Messages, 2 conversations with unread messages");
    expect(render({ signedIn: true, pathname: "/home", messagesCount: 1 })[4].getAttribute("aria-label")).toBe(
      "Messages, 1 conversation with unread messages",
    );
  });

  it("has no dot and no extra name with nothing unread", () => {
    const links = render({ signedIn: true, pathname: "/home", messagesCount: 0 });
    expect(links.some((link) => link.querySelector(".railrow__dot"))).toBe(false);
    expect(links.some((link) => link.hasAttribute("aria-label"))).toBe(false);
  });

  it("has no Explore and no Agent item", () => {
    const links = render({ signedIn: true, pathname: "/home", messagesCount: 3 });
    expect(links.map(label).join(" ")).not.toMatch(/explore|agent/i);
    expect(links.map((link) => link.getAttribute("href")).join(" ")).not.toMatch(/\/(explore|agent)/);
  });
});

describe("the bottom bar, signed out", () => {
  it("draws Search · Sell · Join, with Sell filled (N-7)", () => {
    const links = render({ signedIn: false, pathname: "/marketplace" });
    expect(links.map(label)).toEqual(["Search", "Sell", "Join"]);
    expect(links.filter((link) => link.classList.contains("bnav__item--primary")).map(label)).toEqual(["Sell"]);
    // Search is the Marketplace: it is lit there.
    expect(links.filter((link) => link.getAttribute("aria-current") === "page").map(label)).toEqual(["Search"]);
  });

  it("sends Sell to sign-up, coming back to the sell form", () => {
    const sell = render({ signedIn: false, pathname: "/marketplace" })[1];
    const url = new URL(sell.getAttribute("href")!, "https://drvn.test");
    expect(url.pathname).toBe("/signup");
    expect(url.searchParams.get("next")).toBe("/sell?action=sell");
  });

  it("never shows an unread dot, whatever count it is handed", () => {
    const links = render({ signedIn: false, pathname: "/marketplace", messagesCount: 4 });
    expect(links.some((link) => link.querySelector(".railrow__dot"))).toBe(false);
  });
});
