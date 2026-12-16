import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { COMPONENT_REGISTRY, type RegistryEntry } from "@/components/registry";

import { COMPONENT_GROUPS, groupOf } from "./component-groups";

/**
 * `docs/component-map.md`: which component to use for what, generated from
 * the registry and from the imports in `src`. For each component it says its
 * job, what it is built from, which components and pages use it, and what it
 * is not for. Never hand-edited: `component-map.test.ts` fails when it is
 * stale (regenerate with `npm run docs:components`), and when a shared
 * component is used by nothing.
 */

const ROOT = join(__dirname, "..", "..", "..");
export const MAP_PATH = join(ROOT, "docs", "component-map.md");

/**
 * Components built ahead of the page that first uses them, with the row of
 * docs/plans/2026-12-tuner-build.md that puts each on a page. The "used by
 * nothing" check lets these through and nothing else. The list only shrinks:
 * the check fails when a name on it is already used (take it off), and when
 * it is longer than WAITING_FOR_PAGE_MOST, which only goes down.
 */
export const WAITING_FOR_PAGE: Record<string, string> = {
  Statement: "5.2, the wall on Home",
  Ruler: "5.2, under your cars on Home",
  Panel: "5.2, the end of the wall on Home",
  CategoryShape: "5.2, the wall's categories on Home",
  Readout: "6.1, the part page's price",
};
export const WAITING_FOR_PAGE_MOST = 5;

/** A file that uses components. */
export type Use = { file: string; names: string[] };

const EXTS = [".tsx", ".ts"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return EXTS.some((e) => name.endsWith(e)) ? [path] : [];
  });
}

/** Where an import specifier points, as a repo path without extension, or null for a package. */
function resolveSpecifier(fromFile: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(ROOT, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = join(dirname(fromFile), spec);
  else return null;
  for (const candidate of [base, ...EXTS.map((e) => base + e)]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return relative(ROOT, candidate).replace(/\.tsx?$/, "");
  }
  for (const e of EXTS) {
    const index = join(base, "index" + e);
    if (existsSync(index)) return relative(ROOT, index).replace(/\.tsx?$/, "");
  }
  return relative(ROOT, base);
}

/** The module paths (no extension) a registry entry can be imported from. */
function homes(entry: RegistryEntry): string[] {
  const own = entry.file.replace(/\.tsx?$/, "");
  const barrel = resolveSpecifier(join(ROOT, "src", "x.ts"), entry.importPath);
  return barrel ? [own, barrel] : [own];
}

/** Every named import (and re-export) of every file under `src`, resolved to module paths. */
function importsOf(file: string): { name: string; from: string }[] {
  const src = readFileSync(file, "utf8");
  const found: { name: string; from: string }[] = [];
  for (const m of src.matchAll(/\b(?:import|export)\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    const from = resolveSpecifier(file, m[2]);
    if (!from) continue;
    for (const part of m[1].split(",")) {
      const name = part
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)[0]
        .trim();
      if (name) found.push({ name, from });
    }
  }
  return found;
}

/** Files that only exist to show or check components: they do not count as a use. */
function isShowcase(path: string): boolean {
  return (
    path.startsWith("src/components/examples/") ||
    path.startsWith("src/stories/") ||
    /\.test\.tsx?$/.test(path) ||
    /\/index\.ts$/.test(path) ||
    path === "src/components/registry.ts"
  );
}

/** `src/app/(product)/garage/[id]/edit/mods-editor.tsx` → `/garage/[id]/edit`. */
export function routeOf(path: string): string | null {
  if (!path.startsWith("src/app/")) return null;
  const all = dirname(path).slice("src/app".length).split("/").filter(Boolean);
  const segments = all.filter((s) => !/^\(.*\)$/.test(s) && !s.startsWith("_"));
  const route = "/" + segments.join("/");
  // A layout is the frame of every page under it; a group's layout names its group.
  if (/\/layout\.tsx?$/.test(path)) {
    const group = all.length && /^\(.*\)$/.test(all[all.length - 1]) ? all[all.length - 1] : null;
    return group ? `${group} frame` : route === "/" ? "root frame" : `${route} frame`;
  }
  return route;
}

/**
 * The shared components one component draws: `<Name` inside its own function
 * (or its whole file when it is the file's only component), counting names
 * the file imports from their home and names defined beside it.
 */
function drawnBy(
  entry: RegistryEntry,
  fileMates: RegistryEntry[],
  imported: Set<string>,
  homesOf: Map<string, string[]>,
): string[] {
  const src = readFileSync(join(ROOT, entry.file), "utf8");
  let body = src;
  if (fileMates.length > 1) {
    const starts = [...src.matchAll(/export\s+(?:async\s+)?function\s+(\w+)/g)].map((m) => ({ at: m.index!, name: m[1] }));
    const i = starts.findIndex((f) => f.name === entry.name);
    if (i !== -1) body = src.slice(starts[i].at, starts[i + 1]?.at ?? src.length);
  }
  const reachable = new Set([...imported, ...fileMates.map((m) => m.name)]);
  return [...homesOf.keys()]
    .filter((name) => name !== entry.name && reachable.has(name) && new RegExp(`<${name}\\b`).test(body))
    .sort();
}

export type ComponentUse = {
  entry: RegistryEntry;
  /** Shared components this one draws (`<Name` inside its own function). */
  builtFrom: string[];
  /** Components that draw this one: the reverse of their `builtFrom`. */
  usedByComponents: string[];
  /** Routes whose files import it (directly), sorted. */
  usedByPages: string[];
  /** Shared or feature files outside the registry and outside routes (hooks, lib). */
  usedByOther: string[];
};

export function collectUses(): ComponentUse[] {
  const files = sourceFiles(join(ROOT, "src")).map((f) => ({ abs: f, rel: relative(ROOT, f) }));
  const byFile = new Map<string, RegistryEntry[]>();
  for (const entry of COMPONENT_REGISTRY) byFile.set(entry.file, [...(byFile.get(entry.file) ?? []), entry]);

  const homesOf = new Map(COMPONENT_REGISTRY.map((e) => [e.name, homes(e)]));
  const uses = new Map<string, Set<string>>(COMPONENT_REGISTRY.map((e) => [e.name, new Set()]));
  const fileUses = new Map<string, Set<string>>();
  for (const { abs, rel } of files) {
    if (isShowcase(rel)) continue;
    for (const { name, from } of importsOf(abs)) {
      const where = homesOf.get(name);
      if (!where || !where.includes(from)) continue;
      uses.get(name)!.add(rel);
      fileUses.set(rel, (fileUses.get(rel) ?? new Set()).add(name));
    }
  }

  // "Built from" is read from each component's own function; "Used by
  // components" is its exact reverse, so the two can never disagree.
  const builtFromOf = new Map(
    COMPONENT_REGISTRY.map((entry) => [
      entry.name,
      drawnBy(entry, byFile.get(entry.file) ?? [], fileUses.get(entry.file) ?? new Set(), homesOf),
    ]),
  );
  const drawnInto = new Map<string, Set<string>>();
  for (const [owner, parts] of builtFromOf) {
    for (const part of parts) drawnInto.set(part, (drawnInto.get(part) ?? new Set()).add(owner));
  }

  return COMPONENT_REGISTRY.map((entry) => {
    const usedByComponents = drawnInto.get(entry.name) ?? new Set<string>();
    const pages = new Set<string>();
    const other = new Set<string>();
    for (const file of uses.get(entry.name)!) {
      const owners = byFile.get(file);
      const route = routeOf(file);
      if (owners) {
        // A component file that imports this one without any of its
        // components drawing it (a helper, a type, a hook): still a use.
        if (!owners.some((o) => builtFromOf.get(o.name)!.includes(entry.name))) other.add(file);
      } else if (route !== null) pages.add(route);
      else other.add(file);
    }
    return {
      entry,
      builtFrom: [...builtFromOf.get(entry.name)!].sort(),
      usedByComponents: [...usedByComponents].sort(),
      usedByPages: [...pages].sort(),
      usedByOther: [...other].sort(),
    };
  });
}

const anchor = (name: string) => `#${name.toLowerCase()}`;
const link = (name: string) => `[${name}](${anchor(name)})`;
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

export function renderComponentMap(uses: ComponentUse[] = collectUses()): string {
  const shared = uses.filter((u) => u.entry.layer !== "feature");
  const features = uses.filter((u) => u.entry.layer === "feature");
  const lines: string[] = [
    "# Component map",
    "",
    "<!-- Generated from src/components/registry.ts and the imports in src by `npm run docs:components`. Do not edit by hand: docs/component-map.md is checked by src/lib/docs/component-map.test.ts. When this file conflicts in a merge, do not settle it by hand: take either side and run `npm run docs:components`. -->",
    "",
    "Which component to use for what. Find the job you need, open the component, and read what it is built from, where it is used already and what it is not for. If nothing here fits, add a component to the system first (`DESIGN.md`, \"Using components\"). Every one is drawn with its examples at `/docs/components`.",
    "",
    "## I need to …",
    "",
  ];
  for (const group of COMPONENT_GROUPS) {
    const inGroup = shared.filter((u) => group.categories.includes(u.entry.category));
    if (inGroup.length === 0) continue;
    lines.push(`- **${group.need}:** ${inGroup
        .map((u) => u.entry.name)
        .sort((a, b) => a.localeCompare(b))
        .map(link)
        .join(", ")}`);
  }
  lines.push("");

  for (const group of COMPONENT_GROUPS) {
    const inGroup = shared
      .filter((u) => group.categories.includes(u.entry.category))
      .sort((a, b) => a.entry.name.localeCompare(b.entry.name));
    if (inGroup.length === 0) continue;
    lines.push(`## ${group.label}`, "", group.about, "");
    for (const u of inGroup) lines.push(...renderEntry(u));
  }

  lines.push(
    "## Features",
    "",
    "Workflows that live with their page and are not shared. Listed so you find them before building another.",
    "",
  );
  for (const u of [...features].sort((a, b) => a.entry.name.localeCompare(b.entry.name))) lines.push(...renderEntry(u));
  return lines.join("\n").replace(/\n+$/, "") + "\n";
}

function renderEntry(u: ComponentUse): string[] {
  const { entry } = u;
  const status = entry.status === "active" ? "" : ` (${entry.status})`;
  const pages = u.usedByPages.map((p) => `\`${p}\``);
  const other = u.usedByOther.map((f) => `\`${f}\``);
  const usedBy = [
    u.usedByComponents.length ? `components ${u.usedByComponents.map(link).join(", ")}` : "",
    pages.length ? `pages ${pages.join(", ")}` : "",
    other.length ? `also ${other.join(", ")}` : "",
  ].filter(Boolean);
  return [
    `### ${entry.name}`,
    "",
    ...(status ? [`*${entry.status[0].toUpperCase()}${entry.status.slice(1)}.*`, ""] : []),
    `- **Job:** ${oneLine(entry.description)}`,
    `- **Use it for:** ${oneLine(entry.use)}`,
    ...(entry.avoid ? [`- **Not for:** ${oneLine(entry.avoid)}`] : []),
    `- **Built from:** ${u.builtFrom.length ? u.builtFrom.map(link).join(", ") : "no other shared component"}`,
    `- **Used by:** ${usedBy.length ? usedBy.join("; ") : WAITING_FOR_PAGE[entry.name] ? `nothing yet: waiting for its page (row ${WAITING_FOR_PAGE[entry.name]})` : "nothing yet"}`,
    `- **Import:** \`${entry.importPath}\` (${groupOf(entry.category).label})`,
    "",
  ];
}
