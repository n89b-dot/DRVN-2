import { DataTable, TextLink } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/DataTable", component: DataTable } satisfies ExampleMeta;

type Order = { id: string; part: string; buyer: string; state: string; total: string; placed: string };

const ORDERS: Order[] = [
  { id: "a1", part: "KW V3 coilover kit", buyer: "Marisol", state: "Paid", total: "$1,895.00", placed: "16 Dec" },
  { id: "b2", part: "034 Motorsport downpipe", buyer: "Tommy", state: "Shipped", total: "$450.00", placed: "15 Dec" },
  { id: "c3", part: "Recaro Pole Position seat, a pair of them with brackets", buyer: "Kaito", state: "Delivered", total: "$1,280.00", placed: "12 Dec" },
];

const columns = [
  { key: "part", head: "Part", cell: (row: Order) => <b>{row.part}</b> },
  { key: "buyer", head: "Buyer", cell: (row: Order) => row.buyer },
  { key: "state", head: "State", cell: (row: Order) => row.state },
  { key: "placed", head: "Placed", dim: true, cell: (row: Order) => row.placed },
  { key: "total", head: "Total", numeric: true, cell: (row: Order) => row.total },
];

export const Default: Example = {
  name: "Orders, with figures that line up",
  render: () => <DataTable caption="Orders" columns={columns} rows={ORDERS} rowKey={(row) => row.id} />,
};

export const WithActionAndFoot: Example = {
  name: "A row action at the end, and a total",
  render: () => (
    <DataTable
      caption="Payouts this week"
      columns={columns}
      rows={ORDERS}
      rowKey={(row) => row.id}
      action={(row) => <TextLink href={`#${row.id}`}>Open</TextLink>}
      actionHead="Open the order"
      foot={["Three orders", "", "", "", "$3,625.00", ""]}
    />
  ),
};

export const Empty: Example = {
  name: "No rows: the table says so",
  render: () => <DataTable caption="Orders" columns={columns} rows={[]} rowKey={(row) => row.id} empty={<p>No orders match.</p>} />,
};
