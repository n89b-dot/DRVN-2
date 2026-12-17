import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/** Round 9, finding 20: photos that didn't load are never "no photos". */

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

const { ListingPhotos } = await import("./listing-photos");

describe("a part's photos (round 9, finding 20)", () => {
  it("a failed read says so, with Try again", () => {
    const html = renderToStaticMarkup(<ListingPhotos unread images={[]} title="Garrett turbo" again="/listings/abc" partId="abc" />);
    expect(html).toContain("This part&#x27;s photos didn&#x27;t load");
    expect(html).toMatch(/<a[^>]*href="\/listings\/abc"[^>]*>Try again<\/a>/);
    expect(html).not.toContain("No photos yet");
  });

  it("read, with none, says the seller hasn't photographed it", () => {
    const html = renderToStaticMarkup(<ListingPhotos unread={false} images={[]} title="Garrett turbo" again="/listings/abc" partId="abc" />);
    expect(html).toContain("No photos yet");
  });
});
