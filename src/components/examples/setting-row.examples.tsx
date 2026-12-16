import { SettingGroup, SettingRow } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/SettingRow", component: SettingRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "A group: each row says what it is set to now; the open one is grey",
  render: () => (
    <div className="max-w-[384px]">
      <SettingGroup label="Account">
        <SettingRow title="Sign-in" value="you@example.com · password set" href="#sign-in" current />
        <SettingRow title="Handle" value="@apexdriver — can't be changed" />
      </SettingGroup>
    </div>
  ),
};

export const Long: Example = {
  name: "A long value wraps under its name",
  render: () => (
    <div className="max-w-[320px]">
      <SettingGroup label="Selling">
        <SettingRow title="Shipping from" value="Rancho Santa Margarita, CA 92688 · 2 days to dispatch" href="#shipping" />
        <SettingRow title="Lowest offer, by default" value="80% of the asking price" href="#offers" />
      </SettingGroup>
    </div>
  ),
};
