// Next's own matcher check. Its docs call it unstable_doesProxyMatch; the
// installed 16.4.3 exports it under the name it had before the rename.
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ update: vi.fn() }));
const blocked = vi.hoisted(() => ({ keys: vi.fn(), revoked: new Set<string>() }));
vi.mock("@/lib/supabase/proxy", () => ({ updateSession: session.update }));
vi.mock("@/lib/copyright/blocked-media", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/copyright/blocked-media")>()),
  // The proxy asks about one object; these tests still say which objects are blocked (null: unknown).
  // A key in `blocked.revoked` is a public copy that was withdrawn.
  mediaGateStatus: async (key: string) => {
    const keys: Set<string> | null | undefined = await blocked.keys();
    if (keys === null) return null;
    if (keys?.has(key)) return "copyright";
    return blocked.revoked.has(key) ? "revoked" : "ok";
  },
}));
session.update.mockImplementation(async () => NextResponse.next());

import { buildContentSecurityPolicy } from "@/lib/csp";

import { config, isSitemapPath, proxy } from "./proxy";

/** The generated policy as directive → sources. */
function directives(policy: string): Map<string, string[]> {
  return new Map(policy.split(";").map((part) => part.trim().split(/\s+/)).filter((p) => p[0]).map(([name, ...sources]) => [name, sources]));
}

afterEach(() => { vi.unstubAllEnvs(); });

describe("Content Security Policy header (N25)", () => {
  it("admits Stripe.js's frame and script origins for the Payment Element and 3-D Secure", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NODE_ENV", "production");
    const response = await proxy(new NextRequest("https://drvn.example/checkout"));
    const policy = directives(response.headers.get("Content-Security-Policy") ?? "");

    // Stripe's integration security guide, Stripe.js set.
    expect(policy.get("frame-src")).toEqual(expect.arrayContaining(["https://js.stripe.com", "https://*.js.stripe.com", "https://hooks.stripe.com"]));
    expect(policy.get("script-src")).toEqual(expect.arrayContaining(["https://js.stripe.com", "https://*.js.stripe.com"]));
    expect(policy.get("connect-src")).toEqual(expect.arrayContaining(["https://api.stripe.com", "https://project.supabase.co", "wss://project.supabase.co"]));
  });

  it("leaves /confirm's own stricter policy in place, and sets the app's everywhere else (7.2)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    const confirm = await proxy(new NextRequest("https://drvn.example/confirm?token_hash=abc&type=email"));
    expect(confirm.headers.get("Content-Security-Policy")).toBeNull();
    for (const path of ["/confirmed", "/confirm/x", "/login"]) {
      const response = await proxy(new NextRequest(`https://drvn.example${path}`));
      expect(response.headers.get("Content-Security-Policy"), path).toContain("default-src 'self'");
    }
  });

  it("stays narrow: no wildcard Stripe origin beyond js.stripe.com, no unsafe script sources in production", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NODE_ENV", "production");
    const response = await proxy(new NextRequest("https://drvn.example/"));
    const policy = directives(response.headers.get("Content-Security-Policy") ?? "");
    const all = [...policy.values()].flat();
    expect(all).not.toContain("https://*.stripe.com");
    expect(all).not.toContain("*");
    expect(all.filter((s) => s.includes("stripe")).every((s) => /^https:\/\/(\*\.js|js|hooks|api)\.stripe\.com$/.test(s))).toBe(true);
    expect(policy.get("script-src")).not.toContain("'unsafe-inline'");
    expect(policy.get("script-src")).not.toContain("'unsafe-eval'");
    expect(policy.get("script-src")?.some((s) => s.startsWith("'nonce-"))).toBe(true);
    expect(policy.get("frame-ancestors")).toEqual(["'none'"]);
    expect(policy.get("form-action")).toEqual(["'self'"]);
    expect(policy.has("upgrade-insecure-requests")).toBe(true);
  });

  it("reports violations to the intake, through both reporting mechanisms", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    const response = await proxy(new NextRequest("https://drvn.example/"));
    const policy = directives(response.headers.get("Content-Security-Policy") ?? "");
    expect(policy.get("report-uri")).toEqual(["/api/monitoring/csp"]);
    expect(policy.get("report-to")).toEqual(["csp"]);
    expect(response.headers.get("Reporting-Endpoints")).toBe('csp="/api/monitoring/csp"');
  });

  it("allows eval and plain http only where the dev server or local stack needs them", () => {
    const dev = directives(buildContentSecurityPolicy({ nonce: "n", supabaseOrigin: "http://127.0.0.1:54321", development: true, allowInsecure: true }));
    expect(dev.get("script-src")).toContain("'unsafe-eval'");
    expect(dev.get("connect-src")).toContain("ws://127.0.0.1:54321");
    expect(dev.has("upgrade-insecure-requests")).toBe(false);
  });

  it("issues a fresh nonce per request", async () => {
    const a = await proxy(new NextRequest("https://drvn.example/"));
    const b = await proxy(new NextRequest("https://drvn.example/"));
    expect(a.headers.get("Content-Security-Policy")).not.toBe(b.headers.get("Content-Security-Policy"));
  });
});

// R69-dmca: Next.js keeps resized images for a month and can't evict one, so
// a photo a copyright takedown removed is refused before the cache answers.
describe("copyright image gate", () => {
  const OWNER = "8f6c2a52-3d1e-4b8a-9c3f-2b1d4e5f6a7b";
  // Signed, as every page sends a member photo since N455 (an unsigned one is
  // refused before the blocklist; see the N940 tests below).
  const liveToken = ["e30", Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url"), "sig"].join(".");
  const source = (file: string) => `https://project.supabase.co/storage/v1/object/sign/listing-images/${OWNER}/${file}?token=${liveToken}`;
  const imageRequest = (file: string) =>
    new NextRequest(`https://drvn.example/_next/image?url=${encodeURIComponent(source(file))}&w=640&q=75`);

  it("runs on optimised images", () => {
    expect(config.matcher).toContain("/_next/image");
  });

  it("refuses a taken-down photo with 451 and nothing cacheable", async () => {
    blocked.keys.mockResolvedValue(new Set([`listing-images/${OWNER}/rehosted.webp`]));
    session.update.mockClear();
    const response = await proxy(imageRequest("rehosted.webp"));
    expect(response.status).toBe(451);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(session.update).not.toHaveBeenCalled();
  });

  it("refuses storage photos, not site images, while no blocklist has been read (N718)", async () => {
    blocked.keys.mockResolvedValue(null);
    const response = await proxy(imageRequest("own-photo.webp"));
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("15");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const site = await proxy(new NextRequest("https://drvn.example/_next/image?url=%2Fhero.png&w=640&q=75"));
    expect(site.status).toBe(200);
  });

  it("passes every other image straight through, with no session work", async () => {
    blocked.keys.mockResolvedValue(new Set([`listing-images/${OWNER}/rehosted.webp`]));
    session.update.mockClear();
    const response = await proxy(imageRequest("own-photo.webp"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
    expect(session.update).not.toHaveBeenCalled();

    blocked.keys.mockClear();
    await proxy(new NextRequest("https://drvn.example/_next/image?url=%2Fhero.png&w=640&q=75"));
    expect(blocked.keys).not.toHaveBeenCalled();
  });
});

describe("an expired member-photo link is refused before the optimiser's cache (N940, #178 review)", () => {
  const OWNER = "8f6c2a52-3d1e-4b8a-9c3f-2b1d4e5f6a7b";
  const token = (exp: number | undefined) =>
    ["e30", Buffer.from(JSON.stringify(exp === undefined ? { url: "x" } : { url: "x", exp })).toString("base64url"), "sig"].join(".");
  const signedRequest = (exp: number | undefined) =>
    new NextRequest(
      `https://drvn.example/_next/image?url=${encodeURIComponent(`https://project.supabase.co/storage/v1/object/sign/car-images/${OWNER}/a.webp?token=${token(exp)}`)}&w=640&q=75`,
    );

  it("refuses an expired, unreadable or expiry-less token with a 404 and nothing cacheable", async () => {
    blocked.keys.mockResolvedValue(new Set());
    for (const exp of [Math.floor(Date.now() / 1000) - 60, undefined]) {
      const response = await proxy(signedRequest(exp));
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("passes a live token through", async () => {
    blocked.keys.mockResolvedValue(new Set());
    const response = await proxy(signedRequest(Math.floor(Date.now() / 1000) + 3600));
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("the image gate refuses unsigned member photos and nothing else (N940, Codex on #178)", () => {
  const OWNER = "8f6c2a52-3d1e-4b8a-9c3f-2b1d4e5f6a7b";
  const gate = (url: string) => proxy(new NextRequest(`https://drvn.example/_next/image?url=${encodeURIComponent(url)}&w=640&q=75`));

  it("refuses a member photo's canonical URL, which an old cached copy could still answer", async () => {
    blocked.keys.mockResolvedValue(new Set());
    const response = await gate(`https://project.supabase.co/storage/v1/object/public/car-images/${OWNER}/a.webp`);
    expect(response.status).toBe(404);
  });

  it("passes avatars, brand assets and other hosts, with no extra call", async () => {
    blocked.keys.mockResolvedValue(new Set());
    session.update.mockClear();
    for (const url of [`https://project.supabase.co/storage/v1/object/public/avatars/${OWNER}/me.webp`, "/landing/hero.webp", "https://images.example/x.jpg"]) {
      const response = await gate(url);
      expect(response.headers.get("x-middleware-next"), url).toBe("1");
    }
    expect(session.update).not.toHaveBeenCalled();
  });
});

describe("gate order and the optimiser's other spellings (N940, #196 review)", () => {
  const OWNER = "8f6c2a52-3d1e-4b8a-9c3f-2b1d4e5f6a7b";
  it("a taken-down photo is 451 even when requested unsigned", async () => {
    blocked.keys.mockResolvedValue(new Set([`car-images/${OWNER}/gone.webp`]));
    const response = await proxy(new NextRequest(`https://drvn.example/_next/image?url=${encodeURIComponent(`https://project.supabase.co/storage/v1/object/public/car-images/${OWNER}/gone.webp`)}&w=640&q=75`));
    expect(response.status).toBe(451);
  });

  it("gates /_next/image/ with a trailing slash too", async () => {
    blocked.keys.mockResolvedValue(new Set([`car-images/${OWNER}/gone.webp`]));
    const response = await proxy(new NextRequest(`https://drvn.example/_next/image/?url=${encodeURIComponent(`https://project.supabase.co/storage/v1/object/public/car-images/${OWNER}/gone.webp`)}&w=640&q=75`));
    expect(response.status).toBe(451);
    expect(config.matcher).toContain("/_next/image/:path*");
  });
});

describe("a signed link is judged as Storage reads it, however it is spelled (N940, #196 review D)", () => {
  const OWNER = "8f6c2a52-3d1e-4b8a-9c3f-2b1d4e5f6a7b";
  const now = Math.floor(Date.now() / 1000);
  const token = (exp: number) => ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ url: "x", exp })).toString("base64url"), "sig"].join(".");
  const base = `https://project.supabase.co/storage/v1/object/sign/car-images/${OWNER}/a.webp`;
  const gate = (source: string, extra = "") => proxy(new NextRequest(`https://drvn.example/_next/image?url=${encodeURIComponent(source)}${extra}&w=640&q=75`));

  it.each([
    ["a percent-encoded token (?token=%65yJ…)", `${base}?token=%65${token(now - 60).slice(1)}`],
    ["no token at all", base],
    ["a token under another parameter only", `${base}?download=1`],
    ["two tokens, the first one live", `${base}?token=${token(now + 3600)}&token=${token(now - 60)}`],
    ["an encoded route (/%73ign/)", `${base.replace("/sign/", "/%73ign/")}?token=${token(now - 60)}`],
    ["the image render route", `${base.replace("/object/sign/", "/render/image/sign/")}?token=${token(now - 60)}`],
    ["a dot-segment route", `${base.replace("/object/", "/x/../object/")}?token=${token(now - 60)}`],
    ["an unreadable token", `${base}?token=%zz`],
  ])("refuses %s with a 404 and nothing cacheable", async (_case, source) => {
    blocked.keys.mockResolvedValue(new Set());
    const response = await gate(source);
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("refuses a request that names two sources, so the gate and the optimiser can't read different ones", async () => {
    blocked.keys.mockResolvedValue(new Set());
    const response = await gate(`${base}?token=${token(now + 3600)}`, `&url=${encodeURIComponent(`${base}?token=${token(now - 60)}`)}`);
    expect(response.status).toBe(404);
  });

  it("refuses the same expired link on a HEAD request and at every width and quality (each is its own cached copy)", async () => {
    blocked.keys.mockResolvedValue(new Set());
    const source = encodeURIComponent(`${base}?token=${token(now - 60)}`);
    const head = await proxy(new NextRequest(`https://drvn.example/_next/image?url=${source}&w=640&q=75`, { method: "HEAD" }));
    expect(head.status).toBe(404);
    for (const [w, q] of [["16", "1"], ["3840", "100"], ["640", ""]]) {
      const response = await proxy(new NextRequest(`https://drvn.example/_next/image?w=${w}&q=${q}&url=${source}`));
      expect(response.status, `w=${w} q=${q}`).toBe(404);
    }
  });

  it("still passes a live link, its token percent-encoded or not", async () => {
    blocked.keys.mockResolvedValue(new Set());
    for (const source of [`${base}?token=${token(now + 3600)}`, `${base}?token=%65${token(now + 3600).slice(1)}`]) {
      const response = await gate(source);
      expect(response.headers.get("x-middleware-next"), source).toBe("1");
    }
  });
});

describe("N715: the proxy's matcher runs on every console path (work review #143)", () => {
  const runs = (url: string) => unstable_doesMiddlewareMatch({ config, url });

  it("runs on the console whatever the path ends in, an image extension included", () => {
    for (const url of ["/admin", "/admin/", "/admin/users", "/admin/users/x.png", "/admin/cases/photo.JPG", "/admin/a/b/c.webp", "/admin/logo.svg"]) {
      expect(runs(url), url).toBe(true);
    }
  });

  it("still runs on pages, actions' own URLs and optimised images", () => {
    for (const url of ["/", "/home", "/listings/123", "/admin-verify", "/api/version", "/_next/image", "/_next/image/"]) {
      expect(runs(url), url).toBe(true);
    }
  });

  it("still skips static assets and public image files outside the console", () => {
    for (const url of ["/_next/static/chunks/main.js", "/favicon.ico", "/logo.png", "/brand/mark.svg", "/administrator.png"]) {
      expect(runs(url), url).toBe(false);
    }
  });
});

describe("N958: only the deployment named production serves a sitemap (work review #156, N1072)", () => {
  const get = (path: string) => proxy(new NextRequest(`https://drvn.example${path}`));

  it("answers 404 for the static and catalogue sitemaps on staging and on an unnamed deployment, without reaching the app", async () => {
    for (const name of ["staging", ""]) {
      vi.stubEnv("DRVN_DEPLOY_ENV", name);
      for (const path of ["/sitemap.xml", "/catalog/sitemap/index.xml", "/catalog/sitemap/listings-0.xml"]) {
        session.update.mockClear();
        const response = await get(path);
        expect(response.status, `${name || "unnamed"} ${path}`).toBe(404);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
        expect(session.update).not.toHaveBeenCalled();
      }
    }
  });

  it("lets the sitemaps through on production, and never touches another path", async () => {
    vi.stubEnv("DRVN_DEPLOY_ENV", "production");
    for (const path of ["/sitemap.xml", "/catalog/sitemap/index.xml"]) {
      expect((await get(path)).status, path).toBe(200);
    }
    vi.stubEnv("DRVN_DEPLOY_ENV", "staging");
    for (const path of ["/", "/marketplace", "/robots.txt", "/sitemap", "/catalog", "/listings/sitemap.xml"]) {
      expect((await get(path)).status, path).toBe(200);
      expect(isSitemapPath(path), path).toBe(false);
    }
    // The proxy runs on these paths at all.
    for (const url of ["/sitemap.xml", "/catalog/sitemap/index.xml"]) expect(unstable_doesMiddlewareMatch({ config, url }), url).toBe(true);
  });
});

describe("a withdrawn public copy (20261124220000)", () => {
  const copy = (name: string) =>
    new NextRequest(`https://drvn.example/_next/image?url=${encodeURIComponent(`https://project.supabase.co/storage/v1/object/public/public-car-images/8f6c2a52-3d1e-4b8a-9c3f-2b1d4e5f6a7b/${name}`)}&w=640&q=75`);

  it("is refused at the optimiser with 404 and nothing cacheable, while a live copy passes with no signed link", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    blocked.keys.mockResolvedValue(new Set());
    blocked.revoked.clear();
    blocked.revoked.add("public-car-images/8f6c2a52-3d1e-4b8a-9c3f-2b1d4e5f6a7b/hidden.webp");
    const refused = await proxy(copy("hidden.webp"));
    expect(refused.status).toBe(404);
    expect(refused.headers.get("Cache-Control")).toBe("no-store");
    // A public copy has no token, and is not a member photo's bare address: it is served.
    const served = await proxy(copy("shown.webp"));
    expect(served.status).toBe(200);
    expect(served.headers.get("x-middleware-next")).toBe("1");
    blocked.revoked.clear();
  });
});

describe("page Cache-Control", () => {
  it("lets a signed-out visitor's browser keep a browse page for Back, and nothing else", async () => {
    const visitor = await proxy(new NextRequest("https://drvn.example/marketplace"));
    expect(visitor.headers.get("Cache-Control")).toBe("private, no-cache");
    const checkout = await proxy(new NextRequest("https://drvn.example/checkout"));
    expect(checkout.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("keeps every page of a signed-in member out of every cache", async () => {
    const member = await proxy(new NextRequest("https://drvn.example/marketplace", { headers: { cookie: "sb-project-auth-token.0=chunk" } }));
    expect(member.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("keeps a response that sets a cookie, or redirects, out of every cache", async () => {
    session.update.mockImplementationOnce(async () => {
      const response = NextResponse.next();
      response.cookies.set("drvn_age_checked", "1");
      return response;
    });
    expect((await proxy(new NextRequest("https://drvn.example/marketplace"))).headers.get("Cache-Control")).toBe("private, no-store");
    session.update.mockImplementationOnce(async () => NextResponse.redirect("https://drvn.example/login"));
    expect((await proxy(new NextRequest("https://drvn.example/marketplace"))).headers.get("Cache-Control")).toBe("private, no-store");
  });
});
