// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("@/components/commerce", () => ({
  PartGrid: ({ children }: { children: React.ReactNode }) => <ul>{children}</ul>,
  PartCard: ({ part }: { part: { title: string } }) => <li>{part.title}</li>,
}));

import type { FrontShelf } from "@/lib/marketplace/front";
import { PRICE_RANGES } from "@/lib/marketplace/ways";

import { JustListed } from "./just-listed";

it("a price range shows only its own parts, and pressed again shows them all (M-1)", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const part = (title: string) => ({ id: title, title }) as FrontShelf["parts"][number];
  const [cheap, middling] = PRICE_RANGES;
  const shelves: FrontShelf[] = [
    { range: null, parts: [part("Knob, $40"), part("Seat, $300")] },
    { range: cheap, parts: [part("Knob, $40"), part("Badge, $20")] },
    { range: middling, parts: [part("Seat, $300")] },
  ];
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<JustListed shelves={shelves} filters={{}} isLoggedIn={false} viewerId={null} />));
  const parts = () => [...host.querySelectorAll("li")].map((el) => el.textContent);
  const press = async (label: string) => act(async () => { [...host.querySelectorAll("button")].find((el) => el.textContent === label)!.click(); });
  expect(parts()).toEqual(["Knob, $40", "Seat, $300"]);
  await press(cheap.label);
  expect(parts()).toEqual(["Knob, $40", "Badge, $20"]);
  await press(middling.label);
  expect(parts()).toEqual(["Seat, $300"]);
  await press(middling.label);
  expect(parts()).toEqual(["Knob, $40", "Seat, $300"]);
  act(() => root.unmount());
});
