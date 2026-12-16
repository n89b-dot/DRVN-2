import { describe, expect, it } from "vitest";

import { GROUPS, IMPLEMENTATION_REGISTRY } from "./implementation-registry";

/**
 * Governance: src/lib/docs/implementation-registry.ts is the typed data source
 * behind /docs/implementation. Ensure ids, groups, and dependencies stay valid.
 */
describe("implementation registry", () => {
  it("has unique ids and resolvable dependencies", () => {
    const ids = new Set<string>();
    for (const item of IMPLEMENTATION_REGISTRY) {
      expect(ids.has(item.id), `duplicate initiative id: ${item.id}`).toBe(false);
      ids.add(item.id);
    }
    for (const item of IMPLEMENTATION_REGISTRY) {
      for (const dep of item.dependsOn ?? []) {
        expect(ids.has(dep), `${item.id} depends on unknown initiative ${dep}`).toBe(true);
      }
      expect(
        GROUPS.some((group) => group.id === item.group),
        `${item.id} references unknown group ${item.group}`,
      ).toBe(true);
      if (item.status === "blocked-external") {
        expect(
          item.externalStep,
          `${item.id} is blocked-external but names no external step`,
        ).toBeTruthy();
      }
    }
  });
});
