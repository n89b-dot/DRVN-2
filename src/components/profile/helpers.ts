type ProfileLink = { label: string; url: string };

export function splitLinks(links: unknown): { website: ProfileLink | null; rest: ProfileLink[] } {
  const arr = (Array.isArray(links) ? links : []) as ProfileLink[];
  const website = arr.find((l) => l.label === "website") ?? null;
  const rest = arr.filter((l) => l !== website);
  return { website, rest };
}

/** A profile's facts, as FactLine takes them (P-7, P-11): rating, sold,
 *  followers, following, cars. Zeros are left out by FactLine. No parts for
 *  sale: the Parts tab shows them. */
export function profileFacts(view: {
  rating: number | null;
  reviewCount: number;
  salesCount: number;
  followerCount: number;
  followingCount: number;
  vehicles: unknown[];
}): { n: number | string | null; label: string }[] {
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  return [
    {
      n: view.rating && view.reviewCount > 0 ? `★ ${view.rating}` : null,
      label: `from ${view.reviewCount} ${plural(view.reviewCount, "review", "reviews")}`,
    },
    { n: view.salesCount, label: "sold" },
    { n: view.followerCount, label: plural(view.followerCount, "follower", "followers") },
    { n: view.followingCount, label: "following" },
    { n: view.vehicles.length, label: plural(view.vehicles.length, "car", "cars") },
  ];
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
