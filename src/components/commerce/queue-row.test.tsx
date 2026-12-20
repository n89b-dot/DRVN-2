import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { QueueRow } = await import("./queue-row");
const { StatusChip } = await import("./order-status");

describe("QueueRow (Tuner 7.3)", () => {
  it("is one link to the record: the thing and its reference, who and why, the quote, and at the right the money, the wait and the state", () => {
    const html = renderToStaticMarkup(
      <QueueRow
        href="/admin/orders/a1"
        title="KW V3 coilover kit"
        reference="a1b2c3d4"
        who="Marisol against Tommy · Not as described"
        quote="The strut is bent."
        money="$1,895.00"
        age="6 days"
        state={<StatusChip tone="danger">Over SLA</StatusChip>}
        testId="dispute-row"
      />,
    );
    expect(html.startsWith('<a href="/admin/orders/a1" class="order order--under queuerow" data-testid="dispute-row">')).toBe(true);
    expect(html).toContain('KW V3 coilover kit<span class="queuerow__ref"> a1b2c3d4</span>');
    expect(html).toContain("Marisol against Tommy · Not as described");
    expect(html).toContain('<span class="queuerow__quote">“The strut is bent.”</span>');
    expect(html).toContain('<span class="queuerow__money">$1,895.00</span><span class="queuerow__age">6 days</span><span class="statusword statusword--danger"><span class="said"><span class="said__now">Over SLA</span></span></span>');
    // Nothing in the row is a control: the actions live on the record.
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toContain("<button");
  });

  it("leaves out the right-hand column when nothing is at stake, and keeps ObjectRow's test id by default", () => {
    const html = renderToStaticMarkup(<QueueRow href="/admin/reports" title="Seat" who="Reported by Kaito" />);
    expect(html).not.toContain("order__actions");
    expect(html).toContain('data-testid="object-row"');
  });

  it("with controls, the row is not one link: its title opens the record and the controls sit under the words", () => {
    const html = renderToStaticMarkup(
      <QueueRow href="/admin/reports" title="Seat" who="Report · unclaimed" testId="case-row" controls={<button type="submit">Claim</button>} />,
    );
    expect(html.startsWith('<div class="order order--under queuerow" data-testid="case-row">')).toBe(true);
    expect(html).toContain('<a href="/admin/reports" class="hover:text-ink">Seat</a>');
    expect(html).toContain('<div class="queuerow__controls"><button type="submit">Claim</button></div>');
  });
});
