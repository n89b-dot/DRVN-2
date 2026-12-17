"use client";

import { chooseTheme, useNight } from "@/lib/theme-turn";

import { FilterButton, FilterGroup } from "./filters";
import { Icon } from "./icons";

/**
 * The theme as a choice of two, Light and Dark, for a settings row (the
 * member's Settings and the console's). It turns the page over the same way
 * as the bar's and the phone menu's switch, and stays in step with them;
 * the `ls-theme` cookie is the only place it is kept.
 */
export function ThemeSetting({ initialNight = false }: { initialNight?: boolean }) {
  const night = useNight(initialNight);
  return (
    <FilterGroup ariaLabel="Theme" segmented hug className="!m-0">
      <FilterButton pressed={!night} onClick={() => chooseTheme(false)}>
        <Icon name="sun" className="h-4 w-4" />
        Light
      </FilterButton>
      <FilterButton pressed={night} onClick={() => chooseTheme(true)}>
        <Icon name="moon" className="h-4 w-4" />
        Dark
      </FilterButton>
    </FilterGroup>
  );
}
