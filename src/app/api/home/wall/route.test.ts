import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { allow, claims, ahead, report } = vi.hoisted(() => ({
  allow: vi.fn(),
  claims: vi.fn(),
  ahead: vi.fn(),
  report: vi.fn(),
}));
vi.mock("@/lib/rate-limit", async (original) => ({ ...(await original<typeof import("@/lib/rate-limit")>()), allowAction: allow }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getClaims: claims } }) }));
vi.mock("@/lib/home/reads", () => ({ readWallsAhead: ahead }));
vi.mock("@/lib/monitoring", () => ({ reportError: report }));

import { RATE_LIMITS } from "@/lib/rate-limit";

import { POST } from "./route";

const MEMBER = "9f2c4e7a-51b6-4d0e-a3c8-7e1f0b2d6a94";

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://drvn.example/api/home/wall", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://drvn.example", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  allow.mockReset().mockResolvedValue(true);
  claims.mockReset().mockResolvedValue({ data: { claims: { sub: MEMBER } } });
  vi.stubEnv("HOME_READ_AHEAD", "on");
  ahead.mockReset().mockResolvedValue({ garage: "g", walls: [{ href: "/home", cards: [{ id: "a" }], complete: true }] });
  report.mockReset();
});

afterEach(() => vi.unstubAllEnvs());

describe("Home's read ahead, its own route (plan: home narrows in place)", () => {
  it("reads the walls ahead for the member signed in, and is never kept", async () => {
    const response = await POST(post({ mode: "ahead" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ garage: "g", walls: [{ href: "/home", cards: [{ id: "a" }], complete: true }] });
    expect(ahead).toHaveBeenCalledWith(expect.anything(), MEMBER, { drawn: null, signal: expect.any(AbortSignal) });
    expect(allow).toHaveBeenCalledWith(RATE_LIMITS.homeAhead, MEMBER);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie");
  });

  it("off unless HOME_READ_AHEAD is on: not found, and nothing is read", async () => {
    for (const value of ["", "off", "true"]) {
      vi.stubEnv("HOME_READ_AHEAD", value);
      expect((await POST(post({ mode: "ahead" }))).status).toBe(404);
    }
    expect(claims).not.toHaveBeenCalled();
    expect(allow).not.toHaveBeenCalled();
    expect(ahead).not.toHaveBeenCalled();
  });

  it("is told only which wall is already drawn, as its address names it", async () => {
    await POST(post({ mode: "ahead", drawn: "car:m3" }));
    expect(ahead).toHaveBeenCalledWith(expect.anything(), MEMBER, { drawn: "car:m3", signal: expect.any(AbortSignal) });
    for (const drawn of [7, null, {}, "x".repeat(201)]) expect((await POST(post({ mode: "ahead", drawn }))).status).toBe(400);
    expect(ahead).toHaveBeenCalledTimes(1);
  });

  it("refuses another site's page before reading anything", async () => {
    const response = await POST(post({ mode: "ahead" }, { origin: "https://elsewhere.example" }));
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(claims).not.toHaveBeenCalled();
    expect(ahead).not.toHaveBeenCalled();
  });

  it("refuses what is not one request in JSON: another mode, a field more, a member, a car, a page size", async () => {
    for (const body of [{ mode: "wall" }, { mode: "ahead", viewer: MEMBER }, { mode: "ahead", whose: "car:x" }, { mode: "ahead", size: 500 }, [], "null", "not json", {}]) {
      const response = await POST(post(body));
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.headers.get("vary")).toBe("Cookie");
    }
    expect((await POST(post({ mode: "ahead" }, { "content-type": "text/plain" }))).status).toBe(415);
    expect((await POST(post({ mode: "ahead" }, { "content-length": "9000" }))).status).toBe(413);
    expect(ahead).not.toHaveBeenCalled();
  });

  it("a visitor not signed in gets 401; past the limit, 429", async () => {
    claims.mockResolvedValueOnce({ data: null });
    expect((await POST(post({ mode: "ahead" }))).status).toBe(401);
    allow.mockResolvedValueOnce(false);
    const limited = await POST(post({ mode: "ahead" }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe(String(RATE_LIMITS.homeAhead.windowSeconds));
    expect(ahead).not.toHaveBeenCalled();
  });

  it("fails closed: its limit is one that refuses when the limiter cannot answer", () => {
    expect(RATE_LIMITS.homeAhead.failClosed).toBe(true);
  });

  it("a read that fails is reported and answered 503, with nothing in it", async () => {
    ahead.mockRejectedValueOnce(new Error("could not read your cars"));
    const response = await POST(post({ mode: "ahead" }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Not now." });
    expect(report).toHaveBeenCalledTimes(1);
  });
});
