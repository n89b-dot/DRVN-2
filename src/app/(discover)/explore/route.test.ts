import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { GET } from "./route";

function follow(address: string) {
  const response = GET(new NextRequest(`https://drvn.test${address}`));
  const to = new URL(response.headers.get("location") ?? "");
  return { status: response.status, origin: to.origin, to: to.pathname + to.search };
}

describe("/explore answers with a redirect to the Marketplace (PRD 2026-12 N-6)", () => {
  it("sends a bare address to the Marketplace, temporarily and on the same site", () => {
    expect(follow("/explore")).toEqual({ status: 307, origin: "https://drvn.test", to: "/marketplace" });
  });

  it("carries the search and shared filters, and drops Explore's own", () => {
    expect(follow("/explore?tab=parts&q=coilovers&category=brakes&condition=used&min=100&max=500&fit=1&vehicle=1-2&page=4&show=builders").to).toBe(
      "/marketplace/brakes-suspension?q=coilovers&condition=used&min=100&max=500&fit=1&vehicle=1-2",
    );
    expect(follow("/explore?tab=updates&ymin=2010&sort=newest").to).toBe("/marketplace");
  });

  it("reads the first of a repeated key and cannot be pointed off the site", () => {
    expect(follow("/explore?q=seats&q=ignored").to).toBe("/marketplace?q=seats");
    expect(follow("/explore?q=//evil.test&category=//evil.test").origin).toBe("https://drvn.test");
  });
});
