import { Button, FilterButton, FilterGroup, Popover } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/Popover", component: Popover } satisfies ExampleMeta;

export const Default: Example = {
  name: "A panel under its button; on a phone, the bottom sheet",
  render: () => (
    <Popover label="Condition" opener={(opener) => <Button variant="ghost" {...opener}>Condition</Button>}>
      {({ close }) => (
        <FilterGroup ariaLabel="Condition" className="!m-0">
          {["New", "Like new", "Used"].map((name) => (
            <FilterButton key={name} pressed={name === "Used"} onClick={close}>{name}</FilterButton>
          ))}
        </FilterGroup>
      )}
    </Popover>
  ),
};

export const Footer: Example = {
  name: "With a footer, held at the sheet's foot on a phone",
  render: () => (
    <Popover
      label="Filters"
      width="s"
      opener={(opener) => <Button variant="ghost" {...opener}>Filters</Button>}
      footer={({ close }) => (
        <>
          <Button variant="quiet">Reset</Button>
          <Button variant="live" onClick={close}>Show parts</Button>
        </>
      )}
    >
      {() => <p>Every filter, one under another.</p>}
    </Popover>
  ),
};
