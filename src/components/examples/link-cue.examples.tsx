import Link from "next/link";

import { LinkCue } from "@/components/ui";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/LinkCue", component: LinkCue } satisfies ExampleMeta;

export const Default: Example = {
  name: "The words on a card that is one link",
  render: () => (
    <Link href="/marketplace" className="grid max-w-[320px] gap-2">
      <span>{LISTINGS.exhaust.title}</span>
      <LinkCue>View part →</LinkCue>
    </Link>
  ),
};
