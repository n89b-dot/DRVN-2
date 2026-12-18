import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";

import { buttonClass, type Button, type ButtonLink } from "./button";

// The types refuse a quiet button at the small size (tsc fails if they don't).
// @ts-expect-error quiet has no small size
const quietSmall: ComponentProps<typeof Button> = { variant: "quiet", size: "s" };
// @ts-expect-error quiet-destructive has no small size either
const quietLinkSmall: ComponentProps<typeof ButtonLink> = { href: "/", variant: "quiet-destructive", size: "s" };
const pillSmall: ComponentProps<typeof Button> = { variant: "live", size: "s" };
// ...and at the large size.
// @ts-expect-error quiet has no large size
const quietLarge: ComponentProps<typeof Button> = { variant: "quiet", size: "l" };
const pillLarge: ComponentProps<typeof ButtonLink> = { href: "/", variant: "live", size: "l" };
void [quietSmall, quietLinkSmall, pillSmall, quietLarge, pillLarge];

/**
 * The Button contract is a mapping from semantic variant to the Livesheet
 * class recipes — these assertions pin the mapping so a refactor can't
 * silently unhook a variant from its stylesheet contract (which the
 * responsive e2e suite selects on).
 */
describe("buttonClass", () => {
  it("maps every variant to its Livesheet recipe", () => {
    expect(buttonClass()).toBe("btn");
    expect(buttonClass("default")).toBe("btn");
    expect(buttonClass("live")).toBe("btn btn--live");
    expect(buttonClass("ghost")).toBe("btn btn--ghost");
    expect(buttonClass("destructive")).toBe("btn btn--destructive");
    expect(buttonClass("quiet")).toBe("relbtn !static");
  });

  it("appends layout-only classes after the recipe", () => {
    expect(buttonClass("live", "mt-4 w-full")).toBe("btn btn--live mt-4 w-full");
  });

  it("the small size adds its recipe; the default adds nothing", () => {
    expect(buttonClass("default", undefined, "s")).toBe("btn btn--s");
    expect(buttonClass("live", "mt-4", "s")).toBe("btn btn--live btn--s mt-4");
    expect(buttonClass("ghost", undefined, "m")).toBe("btn btn--ghost");
  });

  it("quiet variants never take the small recipe: they are not positioned, so its invisible edge would spread", () => {
    expect(buttonClass("quiet", undefined, "s")).toBe("relbtn !static");
    expect(buttonClass("quiet-destructive", undefined, "s")).toBe("relbtn relbtn--danger !static");
  });

  it("the large size adds its recipe to the pills only (a page's one main action, 56px)", () => {
    expect(buttonClass("live", undefined, "l")).toBe("btn btn--live btn--l");
    expect(buttonClass("default", "w-full", "l")).toBe("btn btn--l w-full");
    expect(buttonClass("quiet", undefined, "l")).toBe("relbtn !static");
  });
});
