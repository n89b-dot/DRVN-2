import { Panel, Wordmark } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/Wordmark", component: Wordmark } satisfies ExampleMeta;

export const Default: Example = {
  name: "The name alone, with its red dot",
  render: () => <Wordmark />,
};

export const OnInk: Example = {
  name: "On the black panel: the letters take the panel's colour, the dot stays red",
  render: () => (
    <Panel as="aside" aria-label="Wordmark on the panel">
      <Wordmark />
    </Panel>
  ),
};
