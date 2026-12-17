import { SettingGroup, SettingRow, ThemeSetting } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/ThemeSetting", component: ThemeSetting } satisfies ExampleMeta;

export const InARow: Example = {
  name: "In Settings' Appearance row (it turns this page over)",
  render: () => (
    <div className="max-w-[480px]">
      <SettingGroup label="Appearance">
        <SettingRow title="Theme" value="This browser" control={<ThemeSetting />} />
      </SettingGroup>
    </div>
  ),
};
