import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ActionFooter } from "./action-footer";
import { Button } from "./button";
import { MessageBubble } from "./messaging";
import { Disclosure } from "./text-link";

describe("the movement marks components carry", () => {
  it("Tick: a Button that is done draws a tick before its words, and not while loading", () => {
    expect(renderToStaticMarkup(<Button done>Saved</Button>)).toMatch(/<svg[^>]*class="[^"]*tick[^"]*"[\s\S]*Saved/);
    expect(renderToStaticMarkup(<Button>Save</Button>)).not.toContain("tick");
    expect(renderToStaticMarkup(<Button done loading pendingLabel="Saving…">Save</Button>)).not.toContain("tick");
  });

  it("Tick: ActionFooter's done status carries a tick", () => {
    const html = renderToStaticMarkup(
      <ActionFooter status={{ kind: "ok", message: "Saved" }}>
        <Button>Save</Button>
      </ActionFooter>,
    );
    expect(html).toMatch(/role="status"[\s\S]*class="[^"]*tick/);
  });

  it("Send: only a bubble just sent lifts", () => {
    expect(renderToStaticMarkup(<MessageBubble sent>Hi</MessageBubble>)).toContain('class="bubble is-sent"');
    expect(renderToStaticMarkup(<MessageBubble>Hi</MessageBubble>)).toContain('class="bubble"');
  });

  it("Unfold: a Disclosure's contents unfold", () => {
    expect(renderToStaticMarkup(<Disclosure summary="More">Body</Disclosure>)).toContain('<details class="unfolds"');
  });
});
