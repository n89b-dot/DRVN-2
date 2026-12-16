import { Foot } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/Foot", component: Foot } satisfies ExampleMeta;

export const Default: Example = {
  name: "Both ends: what DRVN is, and the way back",
  render: () => <Foot left="DRVN — used parts from modified cars" right="← Back to the marketplace" />,
};

export const LeftOnly: Example = {
  name: "Left end only",
  render: () => <Foot left="DRVN — used parts from modified cars" />,
};

export const Columns: Example = {
  name: "Columns: the site's footer, with a note and the ruled line",
  render: () => (
    <Foot
      left="© 2026 DRVN"
      right="Terms · Privacy"
      columns={[
        { label: "Marketplace", links: [{ href: "/marketplace", label: "All parts" }, { href: "/marketplace/engine", label: "Engine" }] },
        { label: "Selling", links: [{ href: "/fees", label: "Fees" }] },
        { label: "DRVN", links: [{ href: "/protection", label: "Buyer protection" }, { href: "/login", label: "Sign in" }] },
      ]}
      note="Payments are handled through DRVN. Free to list; 10% when a part sells."
    />
  ),
};
