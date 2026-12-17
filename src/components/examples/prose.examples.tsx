import { Prose } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/Prose", component: Prose } satisfies ExampleMeta;

export const WithContents: Example = {
  name: "A policy, with its contents list",
  render: () => (
    <Prose contents foot={<p className="text-ink-3">The five policies go here.</p>}>
      <h2>1. What DRVN is</h2>
      <p>
        DRVN is a platform. Members list parts for other members to buy. <strong>We are not the seller.</strong> Every part is sold by
        the member who listed it.
      </p>
      <h2>2. Your account</h2>
      <p>You need an account to sell. You must be at least 18, and keep your sign-in details to yourself.</p>
      <h2>3. Listing parts</h2>
      <p>When you list a part you confirm that:</p>
      <ul>
        <li>you own it and have the right to sell it;</li>
        <li>your description and photos are accurate and of the actual item;</li>
        <li>
          fitment notes are <em>your</em> statement, offered as information.
        </li>
      </ul>
    </Prose>
  ),
};

export const Plain: Example = {
  name: "Just the column",
  render: () => (
    <Prose>
      <p>
        The fee applies to the whole amount the buyer pays, item and shipping together, so the split between price and postage never
        changes what DRVN charges.
      </p>
    </Prose>
  ),
};
