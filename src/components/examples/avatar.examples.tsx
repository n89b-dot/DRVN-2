import { Avatar } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Members/Avatar", component: Avatar } satisfies ExampleMeta;

export const Default: Example = {
  name: "Every size: 24, 40, 48, 64 and 88",
  render: () => (
    <div className="flex flex-wrap items-end gap-4">
      <Avatar size="xs" initials="LP" />
      <Avatar size="sm" initials="KN" />
      <Avatar size="md" initials="MR" />
      <Avatar size="lg" initials="TO" />
      <Avatar size="xl" initials="KN" />
    </div>
  ),
};

export const OneLetter: Example = {
  name: "A member with a one-word name",
  render: () => <Avatar initials="S" />,
};
