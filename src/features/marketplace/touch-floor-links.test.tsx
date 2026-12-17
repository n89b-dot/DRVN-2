import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/marketplace" }));

const { SaveSearchButton } = await import("./save-search-button");

/** Save search stands on its own: it has the 40px press area (round 9, 31). */
const pressed = (html: string, words: string) => new RegExp(`<button[^>]*class="[^"]*jumplink--press[^"]*"[^>]*>${words}<`).test(html);

describe("text actions at the touch floor", () => {
  it("Save search, signed in or out", () => {
    expect(pressed(renderToStaticMarkup(<SaveSearchButton params={{ q: "coilovers" }} signedIn />), "Save search")).toBe(true);
    expect(pressed(renderToStaticMarkup(<SaveSearchButton params={{ q: "coilovers" }} signedIn={false} />), "Save search")).toBe(true);
  });
});
