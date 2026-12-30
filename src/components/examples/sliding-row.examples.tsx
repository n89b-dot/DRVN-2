import Link from "next/link";

import { Media, SlidingRow } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/SlidingRow", component: SlidingRow } satisfies ExampleMeta;

const TYPES = ["Exhaust & Downpipes", "Intakes", "Turbos & Superchargers", "Coilovers & Springs", "Pads & Rotors", "Seats & Harnesses"];

export const Default: Example = {
  name: "On a phone it slides, the third card cut by the edge; wider it is a grid",
  render: () => (
    <SlidingRow label="Part types" className="gap-3 min-[901px]:grid min-[901px]:grid-cols-6 max-[900px]:[&>li]:w-[40%]">
      {TYPES.map((name) => (
        <li key={name}>
          <Link prefetch={false} href="#type" className="grid content-start gap-2">
            <Media alt="" className="aspect-square rounded-[var(--radius-photo)]" sizes="200px" fallback="part" />
            <span>{name}</span>
          </Link>
        </li>
      ))}
    </SlidingRow>
  ),
};
