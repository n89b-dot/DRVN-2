"use client";

import { useState } from "react";

import { Icon, Media, Menu, type MenuItem } from "@/components/ui";
import { carTitle } from "@/lib/vehicles/label";

import { CARS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/Menu", component: Menu } satisfies ExampleMeta;

const CHOICES = [
  { key: "all", label: "All parts", picture: <Icon name="grid" className="h-5 w-5" /> },
  ...[CARS.golfR, CARS.giulia, CARS.mr2].map((car) => ({
    key: car.slug,
    label: carTitle(car),
    picture: car.cover_image_url ? <Media src={car.cover_image_url} alt="" sizes="48px" /> : <Icon name="garage" className="h-5 w-5" />,
  })),
  { key: "following", label: "Following", picture: <Icon name="people" className="h-5 w-5" /> },
];

function Whose({ start }: { start: string }) {
  const [chosen, setChosen] = useState(start);
  const current = CHOICES.find((c) => c.key === chosen)!;
  const items: MenuItem[] = CHOICES.map((c) => ({ ...c, onSelect: () => setChosen(c.key) }));
  return (
    <Menu
      label={`Showing ${current.label}. Change whose parts`}
      picture={current.picture}
      chevron
      items={items}
      form="choice"
      chosen={chosen}
    />
  );
}

export const Choice: Example = {
  name: "One of several: each car by its photo, the chosen one black, a long name wraps",
  render: () => <Whose start={CARS.golfR.slug} />,
};

export const ChoiceNoPhoto: Example = {
  name: "The chosen car has no photo: the garage mark stands in",
  render: () => <Whose start={CARS.giulia.slug} />,
};

export const Actions: Example = {
  name: "Things to do with a member: a link, then two actions",
  render: () => (
    <Menu
      label="More about Kaito"
      opener={<Icon name="more" className="h-5 w-5" />}
      round
      form="actions"
      items={[
        { key: "profile", label: "Profile", picture: <Icon name="user" className="h-5 w-5" />, href: "#profile" },
        { key: "report", label: "Report", picture: <Icon name="flag" className="h-5 w-5" />, onSelect: () => {} },
        { key: "block", label: "Block", picture: <Icon name="close" className="h-5 w-5" />, onSelect: () => {} },
      ]}
    />
  ),
};
