import { Avatar } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Members/Avatar", component: Avatar } satisfies ExampleMeta;

export const Default: Example = {
  name: "Every size: 24, 32, 40, 48, 56, 64 and 88",
  render: () => (
    <div className="flex flex-wrap items-end gap-4">
      <Avatar size="xs" name="Lena Park" />
      <Avatar size="s" name="Lena Park" />
      <Avatar size="sm" name="Kai Nakamura" />
      <Avatar size="md" name="Marisol Reyes" />
      <Avatar size="ml" name="Marisol Reyes" />
      <Avatar size="lg" name="Tom Okafor" />
      <Avatar size="xl" name="Kai Nakamura" />
    </div>
  ),
};

export const OneLetter: Example = {
  name: "A member with a one-word name",
  render: () => <Avatar name="@sam" />,
};
