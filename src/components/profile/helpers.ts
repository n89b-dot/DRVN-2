type ProfileLink = { label: string; url: string };

export function splitLinks(links: unknown): { website: ProfileLink | null; rest: ProfileLink[] } {
  const arr = (Array.isArray(links) ? links : []) as ProfileLink[];
  const website = arr.find((l) => l.label === "website") ?? null;
  const rest = arr.filter((l) => l !== website);
  return { website, rest };
}

/** A profile's facts, as FactLine takes them (P-7, P-11): rating, sold,
 *  followers, following, cars. Zeros are left out by FactLine, and so is a
 *  count that could not be read (null). No parts for sale: the Parts tab
 *  shows them. Cars are left out when the cars could not be read. */
export function profileFacts(view: {
  rating: number | null;
  reviewCount: number | null;
  salesCount: number | null;
  followerCount: number | null;
  followingCount: number | null;
  vehicles: unknown[];
  carsFailed?: boolean;
}): { n: number | string | null; label: string }[] {
  const plural = (n: number | null, one: string, many: string) => (n === 1 ? one : many);
  const reviews = view.reviewCount ?? 0;
  const cars = view.carsFailed ? null : view.vehicles.length;
  return [
    {
      n: view.rating && reviews > 0 ? `★ ${view.rating}` : null,
      label: `from ${reviews} ${plural(reviews, "review", "reviews")}`,
    },
    { n: view.salesCount, label: "sold" },
    { n: view.followerCount, label: plural(view.followerCount, "follower", "followers") },
    { n: view.followingCount, label: "following" },
    { n: cars, label: plural(cars, "car", "cars") },
  ];
}

/** What is on a car, in one line: up to three names (each mod's brand, else
 *  its product), once each, then how many more mods there are. Null with
 *  nothing on it. */
export function modsLine(names: string[], count: number): { names: string; more: number } | null {
  if (count === 0) return null;
  const shown: string[] = [];
  for (const name of names) {
    if (shown.length === 3) break;
    if (!shown.some((s) => s.toLowerCase() === name.toLowerCase())) shown.push(name);
  }
  if (shown.length === 0) return { names: `${count} ${count === 1 ? "mod" : "mods"}`, more: 0 };
  return { names: shown.join(" · "), more: Math.max(0, count - shown.length) };
}

/** "Member since 2026", or nothing without a date. */
export function memberSince(createdAt: string | null | undefined): string | null {
  return createdAt ? `Member since ${new Date(createdAt).getFullYear()}` : null;
}

/** The website first, then the other links, as ProfileHeader shows them. */
export function headerLinks(links: unknown): { label: string; href: string }[] {
  const { website, rest } = splitLinks(links);
  const bare = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return [
    ...(website ? [{ label: bare(website.url), href: website.url }] : []),
    ...rest.filter((l) => l.url).map((l) => ({ label: l.label || bare(l.url), href: l.url })),
  ];
}

/** The first word of a name, for "Follow Kaito …"; the handle without a name. */
export function firstName(displayName: string | null | undefined, username: string | null | undefined): string {
  const first = displayName?.trim().split(/\s+/)[0];
  return first || (username ? `@${username}` : "this member");
}
