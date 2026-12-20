"use client";

import { Component, type ComponentType, type ReactNode } from "react";

import { COMPONENT_EXAMPLES } from "@/components/examples";
import { examplesOf } from "@/components/examples/types";
import { Block, FieldError, TileHead } from "@/components/ui";
import { cx } from "@/lib/format";

/** What the page knows about a component, from the registry. */
export type ComponentTileEntry = {
  name: string;
  importPath: string;
  status: string;
  description: string;
  use: string;
  avoid?: string;
};

/**
 * The registry writes in a little Markdown: `code` and **bold**. Draw those
 * as code and bold; everything else is plain text.
 */
export function RegistryText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((part, i) => {
        if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) return (
            <code key={i} className="rounded-field bg-canvas-2 px-1 text-ink">
              {part.slice(1, -1)}
            </code>
          );
        if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
        return part;
      })}
    </>
  );
}

/** One example that fails to draw says so in place, and the rest of the board still draws. */
class ExampleBoundary extends Component<{ label: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <FieldError>
          {this.props.label} could not be drawn: {this.state.error.message}
        </FieldError>
      );
    }
    return this.props.children;
  }
}

/**
 * One shared component on `/docs/components`: its name, what it is, when to
 * use it and when not to (all from the registry), then every example from its
 * file in `src/components/examples`, drawn with the real component.
 */
export function ComponentTile({ entry }: { entry: ComponentTileEntry }) {
  const mod = COMPONENT_EXAMPLES[entry.name];
  const examples = mod ? examplesOf(mod) : [];
  const wide = mod?.default.parameters?.layout === "fullscreen";
  return (
    <Block
      as="section"
      id={`component-${entry.name}`}
      aria-labelledby={`component-${entry.name}-name`}
      className={cx("min-w-0 scroll-mt-24", wide && "lg:col-span-2")}
    >
      <TileHead
        label={
          <span role="heading" aria-level={3} id={`component-${entry.name}-name`}>
            {entry.name}
            {entry.status !== "active" ? <span className="text-ink-3"> · {entry.status}</span> : null}
          </span>
        }
        end={<span className="kv min-w-0 [overflow-wrap:anywhere]">{entry.importPath}</span>}
      />
      <p className="text-body">
        <RegistryText text={entry.description} />
      </p>
      <dl className="mt-2 grid gap-1 text-label leading-relaxed text-ink-3">
        <div>
          <dt className="inline font-[600] text-ink">Use it for: </dt>
          <dd className="inline">
            <RegistryText text={entry.use} />
          </dd>
        </div>
        {entry.avoid ? (
          <div>
            <dt className="inline font-[600] text-ink">Not for: </dt>
            <dd className="inline">
              <RegistryText text={entry.avoid} />
            </dd>
          </div>
        ) : null}
      </dl>
      {examples.length === 0 ? (
        <FieldError className="mt-4">
          No example yet: add src/components/examples for {entry.name}.
        </FieldError>
      ) : (
        examples.map(([key, example]) => {
          const Render = example.render as ComponentType;
          return (
            <figure key={key} className="mt-4 min-w-0">
              <figcaption className="mb-2 text-label text-ink-3">{example.name}</figcaption>
              <div className="min-w-0">
                <ExampleBoundary label={`${entry.name}: ${example.name}`}>
                  <Render />
                </ExampleBoundary>
              </div>
            </figure>
          );
        })
      )}
    </Block>
  );
}
