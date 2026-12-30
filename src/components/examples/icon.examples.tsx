import { Icon, type IconName } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default {
  title: "Page frame/Icon",
  component: Icon,
} satisfies ExampleMeta;

/** Every name in the set. A record, so a name added to `IconName` and missing here fails the typecheck. */
const NAMES: Record<IconName, true> = {
  home: true,
  compass: true,
  market: true,
  garage: true,
  user: true,
  settings: true,
  bell: true,
  bookmark: true,
  check: true,
  heart: true,
  play: true,
  back: true,
  sell: true,
  comment: true,
  repost: true,
  smile: true,
  sun: true,
  moon: true,
  rail: true,
  cart: true,
  image: true,
  gauge: true,
  scale: true,
  box: true,
  flag: true,
  card: true,
  share: true,
  book: true,
  filter: true,
  search: true,
  eye: true,
  "eye-off": true,
  agent: true,
  plus: true,
  menu: true,
  more: true,
  close: true,
  "chevron-down": true,
  "chevron-right": true,
  grid: true,
  people: true,
  turn: true,
  "sign-out": true,
  tag: true, boost: true, lamp: true, "arrow-left": true, "arrow-right": true,
};

const ALL = Object.keys(NAMES) as IconName[];

export const Default: Example = {
  name: "Every icon, with its name",
  render: () => (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-4 p-0">
      {ALL.map((name) => (
        <li key={name} className="flex flex-col items-center gap-2">
          <Icon name={name} className="h-6 w-6" />
          <span className="text-label">{name}</span>
        </li>
      ))}
    </ul>
  ),
};

export const Sizes: Example = {
  name: "Sizes in use: 16px in rows, 20px default and in the bottom bar",
  render: () => (
    <div className="flex items-center gap-4">
      <Icon name="cart" className="h-4 w-4" />
      <Icon name="cart" />
      <Icon name="cart" className="h-6 w-6" />
    </div>
  ),
};
