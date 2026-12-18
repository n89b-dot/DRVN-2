import { CarPill } from "@/components/commerce";
import { Deck, StatementBlock, TextLink } from "@/components/ui";

import { CARS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default {
  title: "Cards and rows/StatementBlock",
  component: StatementBlock,
} satisfies ExampleMeta;

export const Shop: Example = {
  name: "A seller's shop in a Deck `statements`: Needs you as the Panel, then three blocks",
  render: () => (
    <Deck layout="statements">
      <StatementBlock
        label="Needs you"
        panel
        line="Oldest offer lapses in 3h 12m"
      >
        <TextLink tone="inline" href="#">
          <strong>2 offers</strong> waiting on you
        </TextLink>
        ,{" "}
        <TextLink tone="inline" href="#">
          <strong>1 order</strong> to dispatch
        </TextLink>
        .
      </StatementBlock>
      <StatementBlock
        label="Live listings"
        line="Eyes on your parts: 1,240 views · 2 drafts"
        link={{ href: "#", label: "Manage stock" }}
      >
        <strong>4 parts</strong> for sale.
      </StatementBlock>
      <StatementBlock
        label="Sold"
        line="Free to list, 10% when it sells."
        link={{ href: "#", label: "See sales" }}
      >
        <strong>1 part</strong> sold.
      </StatementBlock>
      <StatementBlock
        label="Payouts"
        line="$310 clearing"
        link={{ href: "#", label: "Open Payouts" }}
      >
        <strong>$1,240</strong> ready to pay out.
      </StatementBlock>
    </Deck>
  ),
};

export const NewSeller: Example = {
  name: "A new seller: nothing counted is said in words, never a large zero",
  render: () => (
    <Deck layout="statements">
      <StatementBlock
        label="Needs you"
        panel
        line="Offers, questions and orders to dispatch show up here."
      >
        <strong>Nothing</strong> is waiting on you.
      </StatementBlock>
      <StatementBlock
        label="Live listings"
        line="List the first part you took off."
        link={{ href: "#", label: "Manage stock" }}
      >
        <strong>Nothing</strong> for sale yet.
      </StatementBlock>
      <StatementBlock
        label="Sold"
        line="Free to list, 10% when it sells."
        link={{ href: "#", label: "See sales" }}
      >
        Your <strong>first sale</strong> shows up here.
      </StatementBlock>
      <StatementBlock
        label="Payouts"
        link={{ href: "#", label: "Open Payouts" }}
      >
        <strong>Paid</strong> two days after delivery.
      </StatementBlock>
    </Deck>
  ),
};

export const NoLabel: Example = {
  name: "No label: the statement is the heading",
  render: () => (
    <div className="max-w-[560px]">
      <StatementBlock
        line="Parts off a car in your garage carry the car with them: open the car's mods and use List it on the line."
        link={{ href: "#", label: "Open the Garage" }}
      >
        List <strong>from your garage.</strong>
      </StatementBlock>
    </div>
  ),
};

export const Row: Example = {
  name: "As a row: the words left, the link right, as tall as the words",
  render: () => (
    <StatementBlock
      row
      line="Parts off a car in your garage carry the car with them: open the car's mods and use List it on the line."
      link={{ href: "#", label: "Open the Garage" }}
    >
      List <strong>from your garage.</strong>
    </StatementBlock>
  ),
};

export const RowWithPills: Example = {
  name: "As a row with the member's cars as pills under its line",
  render: () => (
    <StatementBlock
      row
      line="Parts off a car in your garage carry the car with them: open the car's mods and use List it on the line."
      more={[CARS.golfR, CARS.giulia].map((car) => (
        <CarPill key={car.id} href="#" car={{ year: car.year, make: car.make, model: car.model, cover: car.cover_image_url }} />
      ))}
      link={{ href: "#", label: "Open the Garage" }}
    >
      List <strong>from your garage.</strong>
    </StatementBlock>
  ),
};
