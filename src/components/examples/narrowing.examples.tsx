import { Narrowing, ObjectRow, RowList, RowTitle } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/**
 * Narrowing wraps the part of a page its filters narrow. On the page, a
 * filter's link dims the list while it loads, then rows that went leave,
 * rows that stayed glide and new rows rise. Drawn here, it is the list.
 */
export default { title: "Page frame/Narrowing", component: Narrowing } satisfies ExampleMeta;

const ORDERS = [
  { id: "o1", name: "KW V3 coilover kit" },
  { id: "o2", name: "Garrett G25-660 turbo" },
  { id: "o3", name: "Brembo GT 6-piston front kit" },
];

export const Default: Example = {
  name: "Around a list of rows a row of filters narrows",
  render: () => (
    <Narrowing keep="example-orders">
      <RowList>
        {ORDERS.map((order) => (
          <ObjectRow key={order.id} as="div">
            <div className="min-w-0">
              <RowTitle href={`/orders/${order.id}`}>{order.name}</RowTitle>
            </div>
          </ObjectRow>
        ))}
      </RowList>
    </Narrowing>
  ),
};
