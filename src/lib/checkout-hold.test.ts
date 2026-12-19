import { expect, it } from "vitest";
import { holdLapsed, statusNow } from "./checkout-hold";

const NOW = Date.parse("2026-12-19T12:00:00Z");
const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();

it("a reserved part is held up to its end, and for sale after it", () => {
  for (const [until, lapsed] of [[at(1), false], [at(0), false], [at(-1), true]] as const) {
    expect(holdLapsed({ status: "reserved", reserved_until: until }, NOW)).toBe(lapsed);
    expect(statusNow({ status: "reserved", reserved_until: until }, NOW)).toBe(lapsed ? "active" : "reserved");
  }
});

it("a reserved part with no end stays held, and no other state is touched by an old end", () => {
  expect(statusNow({ status: "reserved", reserved_until: null }, NOW)).toBe("reserved");
  expect(statusNow({ status: "reserved" }, NOW)).toBe("reserved");
  for (const status of ["sold", "paused", "draft", "removed", "archived", "active"]) {
    expect(statusNow({ status, reserved_until: at(-60) }, NOW)).toBe(status);
  }
});
