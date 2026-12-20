import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));

const { digestPhotos, renderDigest } = await import("./saved-search-digests");

const ORIGIN = "https://drvn.example";
const item = (n: number) => ({ id: `listing-${n}`, title: `Part ${n}`, price_cents: 12_500 });

describe("renderDigest", () => {
  it("names one match in the subject and links each part, the search and the opt-outs", () => {
    const email = renderDigest({ search_name: "E46 coilovers", href: "/marketplace?q=coilovers", match_count: 1, items: [item(1)] }, ORIGIN);
    expect(email.subject).toBe("New match for E46 coilovers: Part 1");
    expect(email.text).toContain("- Part 1 ($125)\n  https://drvn.example/listings/listing-1");
    expect(email.text).toContain("See them all: https://drvn.example/marketplace?q=coilovers");
    expect(email.text).toContain("Stop these emails: https://drvn.example/settings/notifications");
    expect(email.text).toContain("Turn off alerts for this search: https://drvn.example/saved");
    expect(email.text).not.toContain("more.");
  });

  it("counts every match and says how many are not listed", () => {
    const email = renderDigest({ search_name: "Wheels", href: "/marketplace/wheels", match_count: 9, items: [1, 2, 3, 4, 5].map(item) }, ORIGIN);
    expect(email.subject).toBe("9 new parts match Wheels");
    expect(email.text).toContain("And 4 more.");
    expect(email.html).toMatch(/<p [^>]*>And 4 more\.<\/p>/);
  });

  it("escapes what members wrote", () => {
    const email = renderDigest({
      search_name: `<script>"x"</script>`, href: "/marketplace", match_count: 2,
      items: [{ id: "a&b", title: `<img src=x onerror=alert(1)>`, price_cents: null }, { bogus: true }],
    }, ORIGIN);
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img");
    expect(email.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(email.html).toContain(`href="https://drvn.example/listings/a%26b"`);
  });

  it("renders the same message every time, so a retry sends the same email", () => {
    const digest = { search_name: "Seats", href: "/marketplace?q=seats", match_count: 2, items: [item(1), item(2)] };
    expect(renderDigest(digest, ORIGIN)).toEqual(renderDigest(digest, ORIGIN));
  });
});

describe("the digest's photos (7.3d)", () => {
  const STORAGE = "https://ref.supabase.co";
  const photos = new Map([["listing-1", `${STORAGE}/storage/v1/object/public/public-listing-images/u1/p1.webp`]]);

  it("shows each part's photo at a fixed 4:3 size with its name as alt text, and the grey space where there is none", () => {
    const email = renderDigest({ search_name: "Seats", href: "/marketplace?q=seats", match_count: 2, items: [item(1), item(2)] }, ORIGIN, photos);
    expect(email.html).toContain(`<img src="${photos.get("listing-1")}" width="96" height="72" alt="Part 1"`);
    expect(email.html.match(/<img /g)).toHaveLength(1);
    expect(email.html).toContain('class="x-photo"');
    expect(email.text).not.toContain("storage");
  });

  it("is the one template, with the search's name in ink between grey words", () => {
    const { html } = renderDigest({ search_name: "Giulia track parts", href: "/marketplace", match_count: 1, items: [item(1)] }, ORIGIN);
    expect(html).toMatch(/<span class="x-tone"[^>]*>New parts matching <\/span><span class="x-ink"[^>]*>Giulia track parts<\/span><span class="x-tone"[^>]*> since our last email:<\/span>/);
    expect(html).toMatch(/<a class="x-btn" href="https:\/\/drvn\.example\/marketplace"[^>]*>See them all<\/a>/);
  });

  function fakeAdmin(images: { listing_id: string; url: string; position: number }[], live: string[], fail = false) {
    const asked: string[] = [];
    return {
      asked,
      from(table: string) {
        asked.push(table);
        const builder: Record<string, unknown> = {};
        for (const m of ["select", "in", "eq", "order", "limit"]) builder[m] = () => builder;
        builder.then = (resolve: (v: unknown) => unknown) => resolve(
          fail ? { data: null, error: { code: "x" } }
          : table === "listing_images" ? { data: images, error: null }
          : { data: live.map((path) => ({ path })), error: null },
        );
        return builder;
      },
    };
  }

  it("uses a photo's public copy, whose address never runs out, and only while the copy is live", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", STORAGE);
    const admin = fakeAdmin([
      { listing_id: "l1", url: `${STORAGE}/storage/v1/object/public/listing-images/u1/a.webp`, position: 0 },
      { listing_id: "l1", url: `${STORAGE}/storage/v1/object/public/listing-images/u1/b.webp`, position: 1 },
      { listing_id: "l2", url: `${STORAGE}/storage/v1/object/public/listing-images/u2/c.webp`, position: 0 },
    ], ["u1/a.webp"]);
    const found = await digestPhotos(admin as never, ["l1", "l2"]);
    expect([...found]).toEqual([["l1", `${STORAGE}/storage/v1/object/public/public-listing-images/u1/a.webp`]]);
    vi.unstubAllEnvs();
  });

  it("sends the email without photos when they can't be read", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", STORAGE);
    expect((await digestPhotos(fakeAdmin([], [], true) as never, ["l1"])).size).toBe(0);
    vi.unstubAllEnvs();
  });
});
