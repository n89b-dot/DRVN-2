// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss, { type AtRule, type Rule } from "postcss";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { BottomNav } from "./bottom-nav";
import { ChatComposer } from "./chat-composer";
import { SplitView } from "./page-frame";

/**
 * Where the phone's bottom bar stands down (PRD N-7), read from the
 * stylesheet itself: the rule in 02-shell.css's phone block that sets
 * `.bnav` to `display: none`, matched against the pages' real markup.
 *
 * The fault it holds: /messages keeps the newest conversation in the page
 * for a wide screen (SplitView `show="list"` with `peek`). A phone never
 * draws that pane, but its composer was still counted as "a composer owns
 * the bottom edge", so the list of conversations had no bottom bar.
 */
const css = readFileSync(join(process.cwd(), "src/app/styles/02-shell.css"), "utf8");

/** The selectors of the phone block's rule that takes the bar away. */
function standDownSelectors(): string[] {
  const found: string[] = [];
  postcss.parse(css).walkAtRules("media", (media: AtRule) => {
    if (!/max-width:\s*900px/.test(media.params)) return;
    media.walkRules((rule: Rule) => {
      if (!rule.selectors.some((selector) => selector.trim() === ".bnav[hidden]")) return;
      if (!rule.some((node) => node.type === "decl" && node.prop === "display" && node.value === "none")) return;
      found.push(...rule.selectors.map((selector) => selector.trim()));
    });
  });
  return found;
}

const composer = (
  <ChatComposer value="" onValueChange={() => {}} onSend={() => {}} canSend={false} placeholder="Message Kaito" inputLabel="Message Kaito" />
);
const bar = <BottomNav items={[{ href: "/messages", label: "Messages", icon: "comment", active: true }]} />;

/** A page inside the shell, as AppShell lays it out, with the bar after it. */
function draw(page: React.ReactNode) {
  document.body.innerHTML = renderToStaticMarkup(
    <div className="shell" data-signed-in="true">
      <div className="shell__body">
        <main id="main">{page}</main>
      </div>
      {bar}
    </div>,
  );
  const nav = document.querySelector<HTMLElement>("nav.bnav")!;
  return standDownSelectors().some((selector) => nav.matches(selector));
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("where the phone's bottom bar stands down (N-7)", () => {
  it("finds the stylesheet's rule", () => {
    const selectors = standDownSelectors();
    expect(selectors).toContain(".bnav[hidden]");
    expect(selectors.some((selector) => selector.includes(".chatbox"))).toBe(true);
  });

  it("keeps the bar on the list of conversations, whose newest is open only beside the list on a wide screen", () => {
    const gone = draw(
      <SplitView show="list" peek paneLabel="Conversation with Kaito" inbox={<p>Kaito</p>}>
        {composer}
      </SplitView>,
    );
    expect(document.querySelector(".splitinbox--list > .splitinbox__pane .chatbox"), "the peek's composer is in the page").not.toBeNull();
    expect(gone).toBe(false);
  });

  it("gives the edge to the composer of an open conversation", () => {
    const gone = draw(
      <SplitView show="detail" paneLabel="Conversation with Kaito" back={{ href: "/messages", label: "All conversations" }} inbox={<p>Kaito</p>}>
        {composer}
      </SplitView>,
    );
    expect(gone).toBe(true);
  });

  it("keeps the bar on a page with no composer", () => {
    expect(draw(<p>Garage</p>)).toBe(false);
  });

  it("keeps the bar over the agent's own chat, whose composer sits above it", () => {
    expect(draw(<section className="agentchat">{composer}</section>)).toBe(false);
  });

  it("stands down for a purchase bar", () => {
    expect(draw(<div className="buybar" />)).toBe(true);
  });
});
