import { WebsitePill } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Members/WebsitePill", component: WebsitePill } satisfies ExampleMeta;

export const Default: Example = {
  name: "A member's website",
  render: () => <WebsitePill label="kaito-nakamura.example.com" href="https://kaito-nakamura.example.com" />,
};

export const LongAddress: Example = {
  name: "A long address on a phone, typed without https",
  render: () => (
    <div className="max-w-[320px]">
      <WebsitePill
        label="tommy-okafor-alfa-romeo-giulia.example.com/parts"
        href="tommy-okafor-alfa-romeo-giulia.example.com/parts"
      />
    </div>
  ),
};
