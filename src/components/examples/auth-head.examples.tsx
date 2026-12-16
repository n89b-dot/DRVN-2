import { AuthHead } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/AuthHead", component: AuthHead } satisfies ExampleMeta;

export const Default: Example = {
  name: "The words that carry it in ink, the rest grey, one line under it",
  render: () => (
    <div className="max-w-[480px]">
      <AuthHead title={<><strong>Sign in</strong> to make an offer.</>} lede="You'll be back on the part straight after." />
    </div>
  ),
};

export const Step: Example = {
  name: "A step of onboarding",
  render: () => (
    <div className="max-w-[480px]">
      <AuthHead step="2 of 2" title={<><strong>What do</strong> you drive?</>} lede="DRVN shows you the parts listed for it. Photos and what's on it can come later." />
    </div>
  ),
};
