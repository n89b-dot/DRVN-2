import { PaymentModeNotice } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/PaymentModeNotice", component: PaymentModeNotice } satisfies ExampleMeta;

export const Default: Example = {
  name: "Test mode",
  render: () => <PaymentModeNotice live={false} />,
};

export const Live: Example = {
  name: "Live payments: it draws nothing",
  render: () => (
    <div className="grid gap-2">
      <PaymentModeNotice live />
      <p>With payments live the notice renders nothing; this line stands in for it.</p>
    </div>
  ),
};
