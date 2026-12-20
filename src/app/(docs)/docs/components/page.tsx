import { COMPONENT_REGISTRY, type RegistryEntry } from "@/components/registry";
import { COMPONENT_GROUPS } from "@/lib/docs/component-groups";

import { DocsJumprow, DocsPagehead, Rule } from "../../_components/docs-page";

import { ComponentTile, type ComponentTileEntry } from "./component-tile";

export const metadata = { title: "Components" };

const SHARED = COMPONENT_REGISTRY.filter((entry) => entry.layer !== "feature");
const FEATURES = COMPONENT_REGISTRY.filter((entry) => entry.layer === "feature");

const byName = (a: RegistryEntry, b: RegistryEntry) => a.name.localeCompare(b.name);

function tileEntry({ name, importPath, status, description, use, avoid }: RegistryEntry): ComponentTileEntry {
  return { name, importPath, status, description, use, avoid };
}

/**
 * Every shared component, drawn from its example file in
 * `src/components/examples` with the real component, grouped by what it is
 * for. What each one is for comes from the registry. `examples.test.tsx`
 * fails when a shared component has no example, so nothing can be missing
 * from this page.
 */
export default function ComponentsPage() {
  return (
    <>
      <DocsPagehead
        index="04"
        liveWord="Components"
        titleRest="— every shared piece"
        mdSlug="components"
        sub={`All ${SHARED.length} shared components, drawn with the real component and fixed example content. Each says what it is for and what to use instead.`}
      />

      <DocsJumprow
        items={[
          ...COMPONENT_GROUPS.map((group) => ({ href: `#${group.id}`, label: group.label })),
          { href: "#features", label: "Features" },
        ]}
      />

      {COMPONENT_GROUPS.map((group) => {
        const entries = SHARED.filter((entry) => group.categories.includes(entry.category)).sort(byName);
        if (!entries.length) return null;
        return (
          <section key={group.id} id={group.id} aria-labelledby={`${group.id}-title`} className="scroll-mt-24 pb-8">
            <div className="mb-3 mt-8">
              <h2 id={`${group.id}-title`} className="text-section font-[600] leading-[1.3] tracking-[-0.01em]">
                {group.label} <span className="text-ink-3">· {entries.length}</span>
              </h2>
              <p className="text-body text-ink-3">{group.about}</p>
            </div>
            <Rule className="mb-4" />
            <div className="grid gap-4 lg:grid-cols-2">
              {entries.map((entry) => (
                <ComponentTile key={entry.name} entry={tileEntry(entry)} />
              ))}
            </div>
          </section>
        );
      })}

      <section id="features" aria-labelledby="features-title" className="scroll-mt-24 pb-8">
        <div className="mb-3 mt-8">
          <h2 id="features-title" className="text-section font-[600] leading-[1.3] tracking-[-0.01em]">
            Features <span className="text-ink-3">· {FEATURES.length}</span>
          </h2>
          <p className="text-body text-ink-3">
            Whole workflows that live with their page, listed so they can be found. They are built from the
            components above and are not shared.
          </p>
        </div>
        <Rule className="mb-4" />
        <div className="tile">
          <table className="spec w-full [overflow-wrap:anywhere]">
            <tbody>
              {[...FEATURES].sort(byName).map((entry) => (
                <tr key={entry.name}>
                  <td>
                    {entry.name}
                    <span className="block text-ink-3">{entry.importPath}</span>
                  </td>
                  <td>
                    {entry.description}
                    <span className="block text-ink-3">
                      Use: {entry.use}
                      {entry.avoid ? ` — Not for: ${entry.avoid}` : ""}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-label leading-relaxed text-ink-3">
          A new shared component goes in src/components/ui or src/components/commerce with an entry in
          src/components/registry.ts and an example file in src/components/examples, in the same change.
          src/components/examples/examples.test.tsx fails when one is missing.
        </p>
      </section>
    </>
  );
}
