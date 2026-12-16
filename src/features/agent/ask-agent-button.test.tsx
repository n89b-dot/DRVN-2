import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui")>()),
  useSidePanel: () => ({ available: () => false, open: () => {} }),
}));

const { AskAgentButton } = await import("./ask-agent-button");

describe("AskAgentButton", () => {
  it("goes to the agent about the thing it sits on, or about nothing in particular in a list's head", () => {
    const html = renderToStaticMarkup(
      <>
        <AskAgentButton about={{ kind: "car", id: "c-1" }} />
        <AskAgentButton />
      </>,
    );
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(["/agent?about=car:c-1", "/agent"]);
  });

  it("is never a greyed button: there is no disabled form", () => {
    const html = renderToStaticMarkup(<AskAgentButton about={{ kind: "listing", id: "l-1" }} />);
    expect(html).not.toContain("disabled");
    expect(html).not.toContain("aria-describedby");
  });
});
