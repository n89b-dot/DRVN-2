import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/** A page that failed offers a way out as well as Try again (round 9, 14). */

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/report-route-error", () => ({ useReportedError: () => {} }));

const { default: DiscoverError } = await import("./(discover)/error");
const { default: ProductError } = await import("./(product)/error");

describe("the error pages", () => {
  const error = Object.assign(new Error("read failed"), { digest: "abc123" });

  it("the public pages lead back to the Marketplace beside Try again", () => {
    const html = renderToStaticMarkup(<DiscoverError error={error} retry={() => {}} />);
    expect(html).toContain("Try again");
    expect(html).toMatch(/<a[^>]*href="\/marketplace"[^>]*>Back to the Marketplace<\/a>/);
  });

  it("a member's pages lead back to Home beside Try again", () => {
    const html = renderToStaticMarkup(<ProductError error={error} retry={() => {}} />);
    expect(html).toContain("Try again");
    expect(html).toMatch(/<a[^>]*href="\/home"[^>]*>Back to Home<\/a>/);
  });
});
