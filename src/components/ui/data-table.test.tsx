import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DataTable } from "./data-table";

type Row = { id: string; name: string; total: string };
const rows: Row[] = [
  { id: "1", name: "KW V3 coilovers", total: "$1,895.00" },
  { id: "2", name: "Downpipe", total: "$450.00" },
];
const columns = [
  { key: "name", head: "Part", cell: (row: Row) => row.name },
  { key: "total", head: "Total", numeric: true, cell: (row: Row) => row.total },
];

describe("DataTable (Tuner 7.3)", () => {
  it("is a real table: a caption, column heads, one <tr> per row, figures right-aligned, a label for each figure on a phone", () => {
    const html = renderToStaticMarkup(
      <DataTable caption="Orders" columns={columns} rows={rows} rowKey={(row) => row.id} rowProps={(row) => ({ "data-testid": `order-${row.id}` })} />,
    );
    expect(html).toContain('<caption class="dtable__caption">Orders</caption>');
    expect(html).toContain('<th scope="col">Part</th>');
    expect(html).toContain('<th scope="col" class="dtable__n">Total</th>');
    expect(html.match(/<tr data-testid="order-\d">/g)).toHaveLength(2);
    // The first cell heads the stacked row; every other figure carries its label.
    expect(html).toContain("<td>KW V3 coilovers</td>");
    expect(html).toContain('<td data-label="Total" class="dtable__n">$1,895.00</td>');
  });

  it("puts the row's action at its end, with a head a screen reader reads, and a foot for totals", () => {
    const html = renderToStaticMarkup(
      <DataTable
        caption="Orders"
        captionHidden
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        action={(row) => <a href={`/o/${row.id}`}>Open</a>}
        actionHead="Open the order"
        foot={["Two orders", "$2,345.00", ""]}
      />,
    );
    expect(html).toContain('class="dtable__caption sr-only"');
    expect(html).toContain('<span class="sr-only">Open the order</span>');
    expect(html).toContain('<td class="dtable__act"><a href="/o/1">Open</a></td>');
    expect(html).toContain('<tfoot><tr><td>Two orders</td><td class="dtable__n" data-label="Total">$2,345.00</td>');
  });

  it("says what it was given in place of an empty table", () => {
    expect(renderToStaticMarkup(<DataTable caption="Orders" columns={columns} rows={[]} rowKey={(row) => row.id} empty={<p>No orders match.</p>} />)).toBe("<p>No orders match.</p>");
  });
});
