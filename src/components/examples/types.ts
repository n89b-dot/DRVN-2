import type { ComponentType, ReactNode } from "react";

/**
 * One example file per shared component: `<kebab-name>.examples.tsx` in this
 * folder, listed in `index.ts`. `/docs/components` draws every component
 * from these files, and `examples.test.ts` fails when a shared component in
 * the registry has none.
 *
 * The shape is Component Story Format 3, so Storybook can read these files
 * as they are (add `../src/components/examples/*.examples.tsx` to its
 * `stories` glob); nothing in them depends on Storybook:
 *
 * - the default export is the meta: `title` is "<Group>/<ComponentName>"
 *   and `component` is the real component;
 * - every named export is one example: `name` says which state it shows,
 *   `render` draws the real component with fixed data from `fixtures.ts`.
 *
 * An example that needs state (an open dialog, a typed value) renders a small
 * component of its own from `render`, so hooks never run inside the gallery.
 * Wrappers use layout utilities only: an example never types a component's
 * style names; it draws the component.
 */
export type ExampleMeta = {
  title: string;
  // The meta names one component; its props differ for every file.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  component: ComponentType<any>;
  parameters?: {
    /** "fullscreen": the example needs the whole width (frames, page skeletons). */
    layout?: "padded" | "fullscreen";
  };
};

export type Example = {
  name: string;
  render: () => ReactNode;
};

export type ExampleModule = { default: ExampleMeta } & { [example: string]: Example | ExampleMeta };

/**
 * The named examples of a module. A module namespace lists its exports in
 * alphabetical order, so `Default` is moved first and the rest keep that order.
 */
export function examplesOf(module: ExampleModule): [string, Example][] {
  const examples = Object.entries(module).filter(
    (entry): entry is [string, Example] =>
      entry[0] !== "default" && typeof (entry[1] as Example).render === "function",
  );
  return [...examples.filter(([key]) => key === "Default"), ...examples.filter(([key]) => key !== "Default")];
}

/** The example file a registry name lives in: `SkeletonPdp` → `skeleton-pdp.examples.tsx`. */
export function exampleFileName(name: string): string {
  const kebab = name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();
  return `${kebab}.examples.tsx`;
}
