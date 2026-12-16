import type { RegistryEntry } from "@/components/registry";

/**
 * How `/docs/components` groups the shared components so a person can find
 * one: by what it is for, built from the registry's categories. Every
 * category belongs to exactly one group (checked in examples.test.ts).
 */
export type ComponentGroup = {
  id: string;
  label: string;
  /** One line under the group's heading. */
  about: string;
  categories: RegistryEntry["category"][];
};

export const COMPONENT_GROUPS: ComponentGroup[] = [
  {
    id: "frame",
    label: "Page frame",
    about: "The frame every page sits in, its heading, and how things arrive on screen.",
    categories: ["foundation", "motion"],
  },
  {
    id: "moving-around",
    label: "Moving around",
    about: "Menus, tabs, filters, steps and pages of results.",
    categories: ["navigation"],
  },
  { id: "actions", label: "Actions", about: "Things a person presses.", categories: ["action"] },
  { id: "forms", label: "Forms", about: "Fields, choices, and the save row under a form.", categories: ["form"] },
  {
    id: "cards-rows",
    label: "Cards and rows",
    about: "A part, a car or an order shown as a card or a row.",
    categories: ["card", "row"],
  },
  {
    id: "facts",
    label: "Facts and states",
    about: "Figures, ratings, labelled values and the small marks that say what state something is in.",
    categories: ["data", "status"],
  },
  {
    id: "notes",
    label: "Notes and loading",
    about: "What a person is told after an action, when there is nothing to show, and while a page loads.",
    categories: ["feedback", "loading"],
  },
  {
    id: "dialogs",
    label: "Dialogs and sheets",
    about: "Things that open over the page.",
    categories: ["overlay"],
  },
  { id: "photos", label: "Photos", about: "Member photos, galleries and uploads.", categories: ["media"] },
  { id: "messages", label: "Messages", about: "Conversations between members.", categories: ["messaging"] },
  {
    id: "buying-selling",
    label: "Buying and selling",
    about: "Offers, orders, deals and the agent.",
    categories: ["commerce"],
  },
  { id: "members", label: "Members", about: "A member's profile and the people they follow.", categories: ["profile", "social"] },
];

export function groupOf(category: RegistryEntry["category"]): ComponentGroup {
  const group = COMPONENT_GROUPS.find((g) => g.categories.includes(category));
  if (!group) throw new Error(`No component group holds the category "${category}"`);
  return group;
}
