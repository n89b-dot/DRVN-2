import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

// Drawn open: the Dialog primitive is stubbed to always show its panel.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), unstable_rethrow: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/components/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui")>()),
  Dialog: ({ children }: { children: ReactNode }) => <div data-dialog>{children}</div>,
}));

const { ActionDialog } = await import("./action-dialog");

const draw = (cannotUndo?: boolean) =>
  renderToStaticMarkup(
    <ActionDialog
      action={async () => null}
      title="Force refund"
      trigger="Force refund"
      hidden={{ order_id: "ord-1" }}
      fields={[{ kind: "amount", label: "Amount (USD)" }, { kind: "reason" }]}
      submitLabel="Refund"
      confirmNote="Refunds the buyer."
      cannotUndo={cannotUndo}
    />
  );

describe("ActionDialog (7.3a)", () => {
  it("says it can't be undone only when told so", () => {
    expect(draw(true)).toContain("This can&#x27;t be undone from here.");
    expect(draw(false)).not.toContain("undone");
  });

  it("has Cancel beside one black submit, and the reason required", () => {
    const html = draw(true);
    expect(html.match(/btn--live/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*class="btn"[^>]*>Cancel<\/button>/);
    expect(html).toMatch(/<textarea(?=[^>]*name="reason")(?=[^>]*required)/);
    expect(html).toContain('name="order_id"');
  });

  it("takes 500 characters of reason unless the action takes more", () => {
    expect(draw(true)).toMatch(/<textarea(?=[^>]*name="reason")(?=[^>]*maxLength="500")/);
    const longer = renderToStaticMarkup(
      <ActionDialog action={async () => null} title="Pause" trigger="Pause" hidden={{}} confirmNote="Stops it." fields={[{ kind: "reason", label: "Reason", maxLength: 1000 }]} submitLabel="Pause" />
    );
    expect(longer).toMatch(/<textarea(?=[^>]*name="reason")(?=[^>]*maxLength="1000")/);
  });
});
