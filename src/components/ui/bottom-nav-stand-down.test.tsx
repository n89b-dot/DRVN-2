// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss, { type AtRule, type Rule } from "postcss";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { BottomNav } from "./bottom-nav";
import { ChatComposer } from "./chat-composer";
import { MobileActionBar } from "./mobile-action-bar";
import { SplitView } from "./page-frame";

/**
 * Where the phone's bottom bar stands down, and what a page's own bottom
 * surface does when it does not (PRD N-7), read from the stylesheet itself:
 * the rules in 02-shell.css's phone block, matched against the pages' real
 * markup.
 *
 * N-7: the bar hides on checkout and on the sell form, and nowhere else.
 * Those two are the component's `hidden`. The stylesheet once took the bar
 * away as well wherever a purchase bar or a reply box was on the page (a
 * part page, the cart, an open conversation), and before that even for a
 * reply box a phone never draws (the list of conversations).
 */
const css = readFileSync(join(process.cwd(), "src/app/styles/02-shell.css"), "utf8");

type Found = { selectors: string[]; decls: Record<string, string> };

/** Every rule in the phone block (900px and down). */
function phoneRules(): Found[] {
  const found: Found[] = [];
  postcss.parse(css).walkAtRules("media", (media: AtRule) => {
    if (!/^\(max-width:\s*900px\)$/.test(media.params.trim())) return;
    media.walkRules((rule: Rule) => {
      const decls: Record<string, string> = {};
      rule.walkDecls((decl) => {
        decls[decl.prop] = decl.value;
      });
      found.push({ selectors: rule.selectors.map((selector) => selector.trim()), decls });
    });
  });
  return found;
}

/** The selectors of the rules that set `prop` to `value` on something named `about`. */
function selectorsThatSet(about: string, prop: string, value: RegExp): string[] {
  return phoneRules()
    .filter((rule) => value.test(rule.decls[prop] ?? "") && rule.selectors.some((selector) => selector.includes(about)))
    .flatMap((rule) => rule.selectors);
}

const composer = (
  <ChatComposer value="" onValueChange={() => {}} onSend={() => {}} canSend={false} placeholder="Message Kaito" inputLabel="Message Kaito" />
);
const buyBar = (
  <MobileActionBar label="Buy" totalLabel="Asking" total="$520" phone testId="buy-bar">
    <button type="button">Buy now</button>
  </MobileActionBar>
);
const conversation = (
  <SplitView show="detail" paneLabel="Conversation with Kaito" back={{ href: "/messages", label: "All conversations" }} inbox={<p>Kaito</p>}>
    {composer}
  </SplitView>
);
const conversations = (
  <SplitView show="list" peek paneLabel="Conversation with Kaito" inbox={<p>Kaito</p>}>
    {composer}
  </SplitView>
);

/** A page inside the shell, as AppShell lays it out, with the bar after it. */
function draw(page: React.ReactNode, { hidden = false, away = false }: { hidden?: boolean; away?: boolean } = {}) {
  document.body.innerHTML = renderToStaticMarkup(
    <div className="shell" data-signed-in="true">
      <div className="shell__body">
        <main id="main">{page}</main>
      </div>
      <BottomNav items={[{ href: "/messages", label: "Messages", icon: "comment", active: true }]} hidden={hidden} />
    </div>,
  );
  const nav = document.querySelector<HTMLElement>("nav.bnav")!;
  // The component sets this once the reader has scrolled down.
  if (away) nav.dataset.away = "true";
  return nav;
}

const matchesAny = (element: Element | null, selectors: string[]) => Boolean(element && selectors.some((selector) => element.matches(selector)));
const takenAway = () => selectorsThatSet(".bnav", "display", /^none$/);
const gone = (nav: Element) => matchesAny(nav, takenAway());

afterEach(() => {
  document.body.innerHTML = "";
});

describe("where the phone's bottom bar stands down (N-7)", () => {
  it("is taken away by the component's `hidden` and by nothing on the page", () => {
    expect(takenAway()).toEqual([".bnav[hidden]"]);
  });

  it("is gone on checkout and the sell form, which set `hidden`", () => {
    expect(gone(draw(<p>Checkout</p>, { hidden: true }))).toBe(true);
  });

  it.each([
    ["a part page, with its buy bar", buyBar],
    ["the cart, with its checkout bar", <div key="cart" className="buybar buybar--wide" />],
    ["an open conversation, with its reply box", conversation],
    ["the list of conversations, whose newest is in the page for a wide screen", conversations],
    ["the agent's own chat", <section key="agent" className="agentchat">{composer}</section>],
    ["a page with nothing at its bottom edge", <p key="garage">Garage</p>],
  ])("stays on %s", (_name, page) => {
    expect(gone(draw(page))).toBe(false);
  });
});

describe("what sits above the bar", () => {
  const liftsBuyBar = () => selectorsThatSet(".buybar", "bottom", /56px/);
  const pinsReplyBox = () => selectorsThatSet(".chatbox", "bottom", /^56px$/);
  const followsDown = (about: string) => selectorsThatSet(about, "transform", /^translateY\(56px\)$/);

  it("finds the stylesheet's rules", () => {
    expect(liftsBuyBar()).toHaveLength(1);
    expect(pinsReplyBox()).toHaveLength(1);
    expect(followsDown(".buybar")).toHaveLength(1);
    expect(followsDown(".chatbox")).toHaveLength(1);
  });

  it("lifts a purchase bar above the bar, and leaves it at the edge where the bar is hidden", () => {
    draw(buyBar);
    expect(matchesAny(document.querySelector(".buybar"), liftsBuyBar())).toBe(true);
    draw(buyBar, { hidden: true });
    expect(matchesAny(document.querySelector(".buybar"), liftsBuyBar())).toBe(false);
  });

  it("pins an open conversation's reply box to the top of the bar, and to the edge while the keyboard has hidden the bar", () => {
    draw(conversation);
    expect(matchesAny(document.querySelector("#main .chatbox"), pinsReplyBox())).toBe(true);
    draw(conversation, { hidden: true });
    expect(matchesAny(document.querySelector("#main .chatbox"), pinsReplyBox())).toBe(false);
  });

  it("leaves alone a reply box a phone never draws, and the agent's, which has its own place", () => {
    draw(conversations);
    expect(document.querySelector(".splitinbox--list > .splitinbox__pane .chatbox"), "the peek's composer is in the page").not.toBeNull();
    expect(matchesAny(document.querySelector("#main .chatbox"), pinsReplyBox())).toBe(false);
    draw(<section className="agentchat">{composer}</section>);
    expect(matchesAny(document.querySelector("#main .chatbox"), pinsReplyBox())).toBe(false);
  });

  it("brings both down to the edge with the bar when it slides away, and not before", () => {
    draw(buyBar);
    expect(matchesAny(document.querySelector(".buybar"), followsDown(".buybar"))).toBe(false);
    draw(buyBar, { away: true });
    expect(matchesAny(document.querySelector(".buybar"), followsDown(".buybar"))).toBe(true);
    draw(conversation);
    expect(matchesAny(document.querySelector("#main .chatbox"), followsDown(".chatbox"))).toBe(false);
    draw(conversation, { away: true });
    expect(matchesAny(document.querySelector("#main .chatbox"), followsDown(".chatbox"))).toBe(true);
  });

  it("keeps the page's last line clear of the bar on a page with a purchase bar", () => {
    const clears = phoneRules()
      .filter((rule) => rule.selectors.some((selector) => selector.endsWith(".shell__body") && !selector.includes(".agentchat")) && "padding-bottom" in rule.decls)
      .flatMap((rule) => rule.selectors);
    draw(buyBar);
    expect(matchesAny(document.querySelector(".shell__body"), clears)).toBe(true);
  });
});
