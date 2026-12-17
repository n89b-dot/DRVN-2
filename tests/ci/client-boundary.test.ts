import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A module marked "use client" sends the server only references to its
 * exports. A component is fine to draw from the server; anything else (a
 * helper, a hook, a constant) is not, and calling one while drawing on the
 * server fails the page ("Attempted to call … from the server but … is on
 * the client"). Neither the type check nor a unit test sees it, so this does:
 * a file that is not itself "use client" never imports a value that is not a
 * component from one that is, directly or through a barrel.
 *
 * It reads every file in src as if it may run on the server. A plain module
 * that is only ever used by client code is listed in CLIENT_ONLY.
 */

const ROOT = resolve(__dirname, "../..");
const SRC = join(ROOT, "src");

/** Plain modules only ever imported by client code, so they never run on
 *  the server. Each with why. */
const CLIENT_ONLY: Record<string, string> = {};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts") ? [path] : [];
  });
}

const source = new Map<string, string>();
const read = (file: string) => {
  if (!source.has(file)) source.set(file, readFileSync(file, "utf8"));
  return source.get(file)!;
};
const isClient = (file: string) => /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use client["']/.test(read(file));

function resolveFrom(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** The module an exported name really comes from, through barrels. */
function origin(file: string, name: string, seen = new Set<string>()): string | null {
  if (seen.has(file)) return null;
  seen.add(file);
  if (isClient(file)) return file;
  const text = read(file);
  for (const m of text.matchAll(/export\s+(type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    if (m[1]) continue;
    for (const part of m[2].split(",")) {
      const bits = part.trim().split(/\s+as\s+/);
      if (!bits[0] || bits[0].startsWith("type ")) continue;
      if ((bits[1] ?? bits[0]).trim() !== name) continue;
      const next = resolveFrom(file, m[3]);
      return next ? origin(next, bits[0].trim(), seen) : null;
    }
  }
  for (const m of text.matchAll(/export\s+\*\s+from\s*["']([^"']+)["']/g)) {
    const next = resolveFrom(file, m[1]);
    const found = next ? origin(next, name, new Set(seen)) : null;
    if (found) return found;
  }
  return file;
}

/** A component's name: PascalCase (QASection too), not an ALL_CAPS constant. */
const component = (name: string) => /^[A-Z]/.test(name) && /[a-z]/.test(name);

function offences(): string[] {
  const found: string[] = [];
  for (const file of files(SRC)) {
    const rel = relative(ROOT, file);
    if (isClient(file) || CLIENT_ONLY[rel]) continue;
    for (const m of read(file).matchAll(/import\s+(type\s+)?(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*["']([^"']+)["']/g)) {
      if (m[1]) continue;
      const target = resolveFrom(file, m[4]);
      if (!target) continue;
      const names: [imported: string, local: string][] = [];
      if (m[2]) names.push(["default", m[2]]);
      for (const part of (m[3] ?? "").split(",")) {
        const trimmed = part.trim();
        if (!trimmed || trimmed.startsWith("type ")) continue;
        const [imported, local] = trimmed.split(/\s+as\s+/);
        names.push([imported.trim(), (local ?? imported).trim()]);
      }
      for (const [imported, local] of names) {
        const from = imported === "default" ? (isClient(target) ? target : null) : origin(target, imported);
        if (from && isClient(from) && !component(local)) found.push(`${rel}: ${local} from ${relative(ROOT, from)}`);
      }
    }
  }
  return found.sort();
}

describe("the client boundary", () => {
  it("no file that can run on the server imports a non-component value from a \"use client\" module", () => {
    expect(offences()).toEqual([]);
  });

  it("lists in CLIENT_ONLY only files that exist and are not client modules", () => {
    for (const rel of Object.keys(CLIENT_ONLY)) {
      expect(existsSync(join(ROOT, rel)), rel).toBe(true);
      expect(isClient(join(ROOT, rel)), rel).toBe(false);
    }
  });
});
