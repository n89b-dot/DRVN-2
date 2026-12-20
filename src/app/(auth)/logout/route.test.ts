import { beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signOut } }) }));

const { POST } = await import("./route");
const { NextRequest } = await import("next/server");

beforeEach(() => signOut.mockReset());

describe("sign-out (6.3e)", () => {
  it("signs out and sends the browser to the sign-in page by a relative address, whatever host the server thinks it is", async () => {
    // The server sees localhost; the browser came on 127.0.0.1. A redirect
    // built from request.url would cross to another origin.
    const request = new NextRequest("http://localhost:3000/logout", {
      method: "POST",
      headers: { origin: "http://localhost:3000", host: "localhost:3000" },
    });
    const response = await POST(request);
    expect(signOut).toHaveBeenCalledOnce();
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/login?signed_out=1");
  });

  it("refuses another site's page", async () => {
    const request = new NextRequest("http://localhost:3000/logout", {
      method: "POST",
      headers: { origin: "https://elsewhere.test", host: "localhost:3000" },
    });
    const response = await POST(request);
    expect(signOut).not.toHaveBeenCalled();
    expect(response.status).toBeGreaterThanOrEqual(400);
  });
});
