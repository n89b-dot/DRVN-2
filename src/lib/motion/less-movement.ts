/**
 * Whether the person has asked their device for less movement ("reduce
 * motion"). DESIGN.md: then every movement is a plain cut.
 *
 * The stylesheet cuts CSS movement (`10-unlayered-motion.css`) and
 * MotionPolicy cuts Motion's. Movement drawn with the Web Animations API
 * (`element.animate`, which neither reaches) asks this first and draws
 * nothing when it is true: Narrow and Arrive.
 */
export const LESS_MOVEMENT_QUERY = "(prefers-reduced-motion: reduce)";

export function lessMovement(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(LESS_MOVEMENT_QUERY).matches;
}
