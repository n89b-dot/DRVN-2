import { SettingGroup, SettingRow } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/SettingGroup", component: SettingGroup } satisfies ExampleMeta;

export const Default: Example = {
  name: "A short group under its label",
  render: () => (
    <div className="max-w-[384px]">
      <SettingGroup label="Privacy">
        <SettingRow title="Product analytics" value="Off in this browser" href="#analytics" />
        <SettingRow title="Blocked members" value="No one" href="#blocked" />
      </SettingGroup>
    </div>
  ),
};

export const NoLabel: Example = {
  name: "Without a label: one row on its own",
  render: () => (
    <div className="max-w-[384px]">
      <SettingGroup>
        <SettingRow title="Sign out" value="Signed in as you@example.com" href="#sign-out" />
      </SettingGroup>
    </div>
  ),
};
