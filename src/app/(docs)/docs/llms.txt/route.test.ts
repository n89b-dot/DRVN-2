import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin/guard", () => ({ getAdminContext: async () => ({ role: "admin" }) }));

const { GET } = await import("./route");

/** The agents' index names the design system the app is built in (round 9, residue). */
describe("the docs' llms.txt", () => {
  it("calls the design system Tuner, not the one it replaced", async () => {
    const text = await (await GET()).text();
    expect(text).toContain("The design\n> system is called Tuner");
    expect(text).not.toContain("Livesheet");
  });
});
