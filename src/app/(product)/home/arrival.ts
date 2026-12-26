import { playLoose } from "@/lib/motion/movement";

/**
 * Arriving on Home (the drawing's home.js; round 9, 25): once, and short.
 * The needle comes in from the edge to the chosen whose, the tabs fade up, the
 * cars slide in where their row is open, and the categories are dealt out one after
 * another; the wall then rises (ColumnWall `enter`). Never after a Back or a
 * tap, and with reduce motion on it is all still.
 *
 * The sentence's count, where it has one, rolls up from 0 at the same
 * moment (WallSentence, through WallProvider's `arrive`).
 */
export function arriveHome(scope: ParentNode = document): void {
  // Where the browser can't say, it stays still.
  if (typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const settle = getComputedStyle(document.documentElement).getPropertyValue("--ease-settle").trim() || "ease-out";

  // The needle stands at --nx; it starts 40px before the band's start.
  const gauge = scope.querySelector<HTMLElement>(".wallhead .ruler__in[data-at]");
  const needle = gauge?.querySelector<HTMLElement>(".ruler__needle");
  if (gauge && needle) {
    const nx = Number.parseFloat(getComputedStyle(gauge).getPropertyValue("--nx")) || 0;
    playLoose(needle, [{ translate: `${-40 - nx}px 0` }, { translate: "0 0" }], { duration: 640, easing: settle, fill: "backwards" });
  }
  const slideIn = (el: HTMLElement, i: number) =>
    playLoose(el, [{ opacity: 0, translate: "16px 0" }, { opacity: 1, translate: "0 0" }], {
      duration: 560,
      delay: 40 + 50 * Math.min(i, 8),
      easing: settle,
      fill: "backwards",
    });
  // The tabs only fade: moved sideways they would lengthen the Ruler's row,
  // which would then read as having more past its end.
  const tabs = scope.querySelector<HTMLElement>(".wallhead .carband__tabs");
  if (tabs) playLoose(tabs, [{ opacity: 0 }, { opacity: 1 }], { duration: 560, delay: 40, easing: settle, fill: "backwards" });
  const whos = [...scope.querySelectorAll<HTMLElement>(".wallhead [data-open] .carband__who")];
  whos.forEach(slideIn);
  // The black under the chosen one comes in with it.
  const piece = scope.querySelector<HTMLElement>(".wallhead [data-open] .carband__cars > .chosen-piece");
  if (piece) slideIn(piece, whos.findIndex((who) => who.getAttribute("aria-current") === "true"));
  // The first row of the bar: the categories.
  const categories = scope.querySelector<HTMLElement>(".wallbar__rows > *");
  categories?.querySelectorAll<HTMLElement>(".fbtn").forEach((chip, i) => {
    playLoose(chip, [{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }], {
      duration: 520,
      delay: 120 + 34 * Math.min(i, 12),
      easing: settle,
      fill: "backwards",
    });
  });
}
