import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/marketplace", unstable_rethrow: () => {} }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/features/moderation/actions", () => ({ fileReport: vi.fn() }));

const { SaveSearchButton } = await import("./save-search-button");
const { ReportButton } = await import("@/features/moderation/report-button");
const { SplitView } = await import("@/components/ui");

/** Save search stands on its own: it has the 40px press area (round 9, 31). */
const pressed = (html: string, words: string) => new RegExp(`<button[^>]*class="[^"]*jumplink--press[^"]*"[^>]*>${words}<`).test(html);

describe("text actions at the touch floor", () => {
  it("Save search, signed in or out", () => {
    expect(pressed(renderToStaticMarkup(<SaveSearchButton params={{ q: "coilovers" }} signedIn />), "Save search")).toBe(true);
    expect(pressed(renderToStaticMarkup(<SaveSearchButton params={{ q: "coilovers" }} signedIn={false} />), "Save search")).toBe(true);
  });

  // Walk-through 14: under 40px tall on a phone.
  it("the way back to Settings (and to any list beside its open item)", () => {
    const html = renderToStaticMarkup(
      <SplitView inbox={<p>List</p>} show="detail" paneLabel="Email" back={{ href: "/settings", label: "Settings" }}>
        <p>Email</p>
      </SplitView>
    );
    expect(/<a[^>]*href="\/settings"[^>]*class="[^"]*jumplink--press/.test(html)).toBe(true);
  });

  it("Report this listing", () => {
    expect(pressed(renderToStaticMarkup(<ReportButton subjectType="listing" subjectId="l1" subjectLabel="Coilovers" isLoggedIn />), "Report this listing")).toBe(true);
  });
});
