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
  /** How a person asks for it: "I need to …" (the component map's index). */
  need: string;
  categories: RegistryEntry["category"][];
};

export const COMPONENT_GROUPS: ComponentGroup[] = [
  {
    id: "frame",
    label: "Page frame",
    about: "The frame every page sits in, its heading, and how things arrive on screen.",
    need: "lay out a page, head it, or bring things on screen",
    categories: ["foundation", "motion"],
  },
  {
    id: "moving-around",
    label: "Moving around",
    about: "Menus, tabs, filters, steps and pages of results.",
    need: "let a person move around: a menu, tabs, filters, steps, pages of results",
    categories: ["navigation"],
  },
  {
    id: "actions",
    label: "Actions",
    about: "Things a person presses.",
    need: "let a person do something: a button or a link",
    categories: ["action"],
  },
  {
    id: "forms",
    label: "Forms",
    about: "Fields, choices, and the save row under a form.",
    need: "ask for input: a field, a choice, a save row",
    categories: ["form"],
  },
  {
    id: "cards-rows",
    label: "Cards and rows",
    about: "A part, a car or an order shown as a card or a row.",
    need: "show a part, a car or an order as a card or a row",
    categories: ["card", "row"],
  },
  {
    id: "facts",
    label: "Facts and states",
    about: "Figures, ratings, labelled values and the small marks that say what state something is in.",
    need: "show a figure, a rating, a labelled value or a status",
    categories: ["data", "status"],
  },
  {
    id: "notes",
    label: "Notes and loading",
    about: "What a person is told after an action, when there is nothing to show, and while a page loads.",
    need: "tell a person what happened, that there is nothing here, or that it is loading",
    categories: ["feedback", "loading"],
  },
  {
    id: "dialogs",
    label: "Dialogs and sheets",
    about: "Things that open over the page.",
    need: "open something over the page: a dialog or a sheet",
    categories: ["overlay"],
  },
  {
    id: "photos",
    label: "Photos",
    about: "Member photos, galleries and uploads.",
    need: "show or upload photos",
    categories: ["media"],
  },
  {
    id: "messages",
    label: "Messages",
    about: "Conversations between members.",
    need: "show a conversation or write a message",
    categories: ["messaging"],
  },
  {
    id: "buying-selling",
    label: "Buying and selling",
    about: "Offers, orders, deals and the agent.",
    need: "show an offer, an order, a deal or the agent",
    categories: ["commerce"],
  },
  {
    id: "members",
    label: "Members",
    about: "A member's profile and the people they follow.",
    need: "show a member, their profile or who they follow",
    categories: ["profile", "social"],
  },
];

export function groupOf(category: RegistryEntry["category"]): ComponentGroup {
  const group = COMPONENT_GROUPS.find((g) => g.categories.includes(category));
  if (!group) throw new Error(`No component group holds the category "${category}"`);
  return group;
}
