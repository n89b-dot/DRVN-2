import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "4f0c0a6e-1111-4222-8333-944455556666" }) }));
vi.mock("@/components/ui/shared-photo", () => ({
  SharedPhoto: ({ name, children }: { name: string; children: ReactNode }) => <div data-shared={name}>{children}</div>,
}));

const { default: Loading } = await import("./loading");

/** The part's page while it loads holds the photo's name in its frame, so a
 *  card's photo grows into it (round 9). */
describe("the part page's loading frame", () => {
  it("names its photo frame after the part in the address, as the card and the page do", () => {
    const html = renderToStaticMarkup(<Loading />);
    expect(html).toContain('data-shared="part-photo-4f0c0a6e-1111-4222-8333-944455556666"');
    expect(html).toMatch(/data-shared="[^"]+"><span class="gbox block aspect-\[4\/3\]/);
  });
});
