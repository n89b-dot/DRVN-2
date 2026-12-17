import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OrderNext } from "./order-next";
import { StatusChip, orderSteps } from "./order-status";

describe("OrderNext: where it is, what to do now, by when (7.1a)", () => {
  it("names the block by its sentence and draws one readout with its unit", () => {
    const html = renderToStaticMarkup(
      <OrderNext
        label={<StatusChip status="paid" />}
        when={{ value: 2, digits: 2, unit: "days", label: "left to dispatch, in business days" }}
        actions={<button type="button">Mark dispatched</button>}
        steps={orderSteps("paid")}
      >
        <strong>Dispatch it</strong> by Thursday 18 December
      </OrderNext>,
    );
    const id = html.match(/<section[^>]*aria-labelledby="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`<h2 class="statement statement--m" id="${id}"><strong>Dispatch it</strong> by Thursday 18 December</h2>`);
    expect(html.match(/class="readout /g)).toHaveLength(1);
    expect(html).toContain('<span class="onext__unit">days</span>');
    expect(html).toContain("left to dispatch, in business days");
    expect(html).toContain('aria-label="Where this order is"');
    expect(html).toContain('class="steps list-none p-0 m-0 steps--row onext__steps"');
  });

  it("draws no readout and no actions when there is nothing to do", () => {
    const html = renderToStaticMarkup(
      <OrderNext label={<StatusChip status="refunded" />} steps={orderSteps("refunded")} note="Banks usually show it within 5 to 10 business days.">
        <strong>Refunded.</strong>
      </OrderNext>,
    );
    expect(html).not.toContain("readout");
    expect(html).not.toContain("onext__act");
    expect(html).toContain('<p class="onext__note">Banks usually show it within 5 to 10 business days.</p>');
  });

  it("draws no figure it cannot say exactly", () => {
    const html = renderToStaticMarkup(
      <OrderNext when={{ value: null, unit: "days", label: "left" }}>
        <strong>Dispatch it</strong>
      </OrderNext>,
    );
    expect(html).not.toContain("onext__when");
  });

  it("draws money as the figure, with no unit, for the money coming next (7.2b)", () => {
    const html = renderToStaticMarkup(
      <OrderNext label="Coming next" when={{ cents: 724500, label: "from 2 sales" }} note="Clears 2 days after delivery.">
        <strong>Clears</strong> Dec 18.
      </OrderNext>,
    );
    expect(html.match(/class="readout /g)).toHaveLength(1);
    expect(html).toContain('<span class="sr-only">$7,245</span>');
    expect(html).not.toContain("onext__unit");
    expect(html).toContain("from 2 sales");
  });

  it("draws no figure when the money can't be said exactly", () => {
    const html = renderToStaticMarkup(
      <OrderNext when={{ cents: null, label: "from 2 sales" }}>
        <strong>Clears</strong> after delivery.
      </OrderNext>,
    );
    expect(html).not.toContain("onext__when");
  });

  it("draws the body first when the black move is in it, and only when there is a body (7.1c review)", () => {
    const first = renderToStaticMarkup(
      <OrderNext actions={<a href="/m">Message the seller</a>} body={<button type="button">Show pickup pass</button>} bodyFirst>
        <strong>Show your Pickup Pass</strong> at handoff
      </OrderNext>,
    );
    expect(first).toContain("onext--body-first");
    const none = renderToStaticMarkup(
      <OrderNext actions={<a href="/m">Message the seller</a>} bodyFirst>
        <strong>Waiting</strong>
      </OrderNext>,
    );
    expect(none).not.toContain("onext--body-first");
  });
});
