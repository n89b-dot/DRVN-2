import { Alert } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/Alert", component: Alert } satisfies ExampleMeta;

export const Default: Example = {
  name: "Every tone",
  render: () => (
    <div className="grid gap-3">
      <Alert title="Shipping is calculated at checkout">The seller ships from Portland, OR.</Alert>
      <Alert tone="live" title="Your offer expires in 2 hours">
        Kaito can accept, counter or pass until then.
      </Alert>
      <Alert tone="warn" title="$1,895.00 held until delivery">
        Paid out to the seller 2 days after the parts arrive.
      </Alert>
      <Alert tone="ok" title="Payouts are set up" role="status">
        Your next sale is paid to the account ending 4821.
      </Alert>
    </div>
  ),
};

export const TitleOnly: Example = {
  name: "Title only",
  render: () => <Alert title="This listing was imported. Check the photos before it goes live." />,
};

export const After: Example = {
  name: "With more after the body",
  render: () => (
    <Alert
      ico="⚠"
      title="Fitment — seller-stated"
      after={
        <ul className="m-0 grid gap-1 pl-5">
          <li>2015–2021 Volkswagen Golf R</li>
          <li>2015–2020 Audi S3</li>
        </ul>
      }
    />
  ),
};
