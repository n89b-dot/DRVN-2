import { BottomNav, type BottomNavItem } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/**
 * The phone's bottom bar. It only shows at 900px and down, where it is fixed to
 * the bottom edge: each example sits in a phone-sized box that holds it
 * (`contain: paint`), so at desktop widths the box is empty. Narrow the
 * window, or view the docs on a phone, to see it.
 */
export default { title: "Moving around/BottomNav", component: BottomNav } satisfies ExampleMeta;

const SIGNED_IN: BottomNavItem[] = [
  { href: "/home", label: "Home", icon: "home", active: true },
  { href: "/marketplace", label: "Marketplace", icon: "market" },
  { href: "/sell", label: "List a part", icon: "plus", primary: true },
  { href: "/garage", label: "Garage", icon: "garage" },
  {
    href: "/messages",
    label: "Messages",
    icon: "comment",
    badge: 2,
    badgeLabel: "Messages, 2 conversations with unread messages",
  },
];

const SIGNED_OUT: BottomNavItem[] = [
  { href: "/marketplace", label: "Marketplace", icon: "market", active: true },
  { href: "/signup?next=%2Fsell", label: "Sell", icon: "sell", primary: true },
  { href: "/signup", label: "Join", icon: "user" },
];

export const Default: Example = {
  name: "Signed in, on Home, 2 unread conversations",
  render: () => (
    <div className="relative h-[80px] max-w-[390px] [contain:paint]">
      <BottomNav items={SIGNED_IN} />
    </div>
  ),
};

export const SignedOut: Example = {
  name: "Signed out, on the Marketplace",
  render: () => (
    <div className="relative h-[80px] max-w-[390px] [contain:paint]">
      <BottomNav items={SIGNED_OUT} />
    </div>
  ),
};
