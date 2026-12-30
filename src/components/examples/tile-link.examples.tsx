import { Media, TileLink } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/TileLink", component: TileLink } satisfies ExampleMeta;

export const Default: Example = {
  name: "A tile that opens, and one with nothing behind it",
  render: () => (
    <div className="grid max-w-[320px] grid-cols-2 gap-3">
      {["Intakes", "Steering"].map((name) => (
        <TileLink key={name} href="#type" className="grid content-start gap-2" unavailable={name === "Steering"}>
          <Media alt="" className="aspect-square rounded-[var(--radius-photo)]" sizes="160px" fallback="part" />
          <span>{name}</span>
        </TileLink>
      ))}
    </div>
  ),
};
