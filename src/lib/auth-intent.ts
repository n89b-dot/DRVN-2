/**
 * What a signed-out visitor was trying to do when we asked them to sign in.
 *
 * Marketplace is public, and so is buying: browsing, searching, opening a part
 * sheet, adding to the cart and checking out all work signed out, because
 * purchasing is the service rather than an account feature (a guest identifies
 * themselves with an email at checkout — see src/lib/guest-checkout.ts).
 *
 * What's left here genuinely needs an account to mean anything: an offer that
 * has to stay attached to a person across counters, notifications and expiry;
 * saves and follows, which *are* account state; listing a part, which needs
 * somewhere to pay out to; and words sent to someone (a message to a seller,
 * a public question, a report), which have to come from somebody. Rather than
 * bouncing those clicks straight to /login, the surface explains why and
 * carries the intent through the whole auth lifecycle.
 *
 * How each one finishes after signing in. Save, like and follow are done for
 * the visitor, once (see takeAuthIntent). An offer, a message, a question
 * and a report send words or money, so they are never sent for anyone: their
 * dialog or box opens, ready, and the visitor sends it.
 */
export const AUTH_INTENTS = [
  "offer",
  "save",
  "save_search",
  "follow",
  "sell",
  "like",
  "message",
  "ask",
  "report",
] as const;

export type AuthIntent = (typeof AUTH_INTENTS)[number];

export function parseAuthIntent(value: unknown): AuthIntent | null {
  return typeof value === "string" && (AUTH_INTENTS as readonly string[]).includes(value)
    ? (value as AuthIntent)
    : null;
}

export type AuthIntentCopy = {
  /** Dialog heading. */
  title: string;
  /** One line on what the action is. */
  lead: string;
  /** Why the account exists — concrete consequences, not persuasion. */
  reasons: string[];
  /** Primary button. Short — "Sign in" — because it sits half-width beside
   *  "Create account" and the heading already names the action; the long
   *  "Sign in and make the offer" wrapped to four lines on a phone. */
  signIn: string;
  /** What happens straight after authentication. */
  returnNote: string;
};

export const AUTH_INTENT_COPY: Record<AuthIntent, AuthIntentCopy> = {
  offer: {
    title: "Sign in to make an offer",
    lead: "An offer is a negotiation with a real seller, so it has to belong to an account.",
    reasons: [
      "The offer stays attached to you, with the seller's reply",
      "You're notified when they accept, counter or decline",
      "Counteroffers and the conversation are kept in one thread",
      "If it's accepted, it becomes an order you can track",
    ],
    signIn: "Sign in",
    returnNote: "You'll come straight back to this part when you're in.",
  },
  save: {
    title: "Sign in to save this",
    lead: "Saved things live on your account so they're there on your next visit.",
    reasons: [
      "Everything you've saved in one list",
      "Kept across devices, not just this browser",
    ],
    signIn: "Sign in",
    returnNote: "You'll come straight back to this page when you're in.",
  },
  save_search: {
    title: "Sign in to save this search",
    lead: "Keep these search criteria on your account for your next visit.",
    reasons: ["Restore this category, vehicle and filters", "Alerts stay off unless you choose to enable them"],
    signIn: "Sign in",
    returnNote: "You'll return to these results and the search will be saved.",
  },
  follow: {
    title: "Sign in to follow",
    lead: "Following is how DRVN knows whose parts to show you first.",
    reasons: [
      "New parts from sellers you follow show up on Home",
      "Kept across devices, not just this browser",
    ],
    signIn: "Sign in",
    returnNote: "You'll come straight back to this page when you're in.",
  },
  sell: {
    title: "Sign in to list a part",
    lead: "A listing is yours — buyers offer on it and pay you for it.",
    reasons: [
      "Offers and questions on your listing come back to you",
      "Views, watchers and the best live offer, tracked per listing",
      "Payouts land in the account you connect",
    ],
    signIn: "Sign in",
    returnNote: "You'll land on the listing form as soon as you're in.",
  },
  like: {
    title: "Sign in to like this",
    lead: "A like is counted once per person, so it comes from an account.",
    reasons: [
      "One like per person, so the count means something",
      "It stays on your account, and you can take it back",
    ],
    signIn: "Sign in",
    returnNote: "You'll come back to this part, liked, when you're in.",
  },
  message: {
    title: "Sign in to message the seller",
    lead: "A message starts a private conversation with a real seller, so it has to belong to an account.",
    reasons: [
      "The seller's reply comes back to you, in Messages",
      "The conversation is kept on your account, not just this browser",
    ],
    signIn: "Sign in",
    returnNote: "You'll come back to this part, with your message ready to write, when you're in.",
  },
  ask: {
    title: "Sign in to ask a question",
    lead: "A question is public and shows who asked it, so it comes from an account.",
    reasons: [
      "The seller is told, and answers on the part's page",
      "The answer is there for you and for the next buyer",
    ],
    signIn: "Sign in",
    returnNote: "You'll come back to this part, with the question box ready, when you're in.",
  },
  report: {
    title: "Sign in to report this",
    lead: "A report comes from an account, so DRVN can follow it up.",
    reasons: [
      "It goes straight to DRVN's review queue",
      "Whoever you report isn't told who reported",
    ],
    signIn: "Sign in",
    returnNote: "You'll come back to this page, with the report open, when you're in.",
  },
};

/** What a signed-out save or like is about — the dialog names it rather
 *  than calling every car a part. */
export type AuthIntentSubject = "part" | "car";

/**
 * The sign-in page's own head when the visitor came from an action (7.2,
 * ruling 12): "Sign in to make an offer." From this fixed list only, keyed
 * by the intent; never words from the address. `to` is the part after "Sign
 * in", drawn grey.
 */
export const AUTH_SIGN_IN_HEAD: Record<AuthIntent, { to: string; back: string }> = {
  offer: { to: "to make an offer.", back: "You'll be back on the part straight after." },
  save: { to: "to save it.", back: "You'll be back where you were straight after." },
  save_search: { to: "to save this search.", back: "You'll be back on these results straight after." },
  follow: { to: "to follow them.", back: "You'll be back where you were straight after." },
  sell: { to: "to list a part.", back: "You'll go straight on to listing it." },
  like: { to: "to like it.", back: "You'll be back where you were straight after." },
  message: { to: "to message the seller.", back: "You'll be back on the part straight after." },
  ask: { to: "to ask a question.", back: "You'll be back on the part straight after." },
  report: { to: "to report it.", back: "You'll be back where you were straight after." },
};

/**
 * The intent a sign-in's `next` carries (`/listings/1?action=offer`), or
 * null. Only an internal path is read, and only its `action`, through
 * parseAuthIntent: anything else says nothing.
 */
export function authIntentFromNext(next: string | null | undefined): AuthIntent | null {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return null;
  const query = next.indexOf("?");
  if (query < 0) return null;
  return parseAuthIntent(new URLSearchParams(next.slice(query + 1).split("#")[0]).get("action"));
}

const SAVE_LEAD: Record<AuthIntentSubject, string> = {
  part: "Saved parts live on your account so they're there on your next visit.",
  car: "Saved cars live on your account, so you can find this one again.",
};

const LIKE_TITLE: Record<AuthIntentSubject, string> = {
  part: "Sign in to like this part",
  car: "Sign in to like this car",
};

const LIKE_RETURN: Record<AuthIntentSubject, string> = {
  part: "You'll come back to this part, liked, when you're in.",
  car: "You'll come back to this car, liked, when you're in.",
};

/** The copy for an intent, worded for what it's about when that's known. */
export function authIntentCopy(intent: AuthIntent, subject?: AuthIntentSubject): AuthIntentCopy {
  const copy = AUTH_INTENT_COPY[intent];
  if (!subject) return copy;
  if (intent === "save") return { ...copy, lead: SAVE_LEAD[subject] };
  if (intent === "like") return { ...copy, title: LIKE_TITLE[subject], returnNote: LIKE_RETURN[subject] };
  return copy;
}

/**
 * Where authentication should return to, with the intent encoded so the page
 * can resume the action it interrupted. Kept as a plain internal path with a
 * query string — `safeRedirectPath` rejects anything else, so this can be
 * handed straight to `?next=`.
 */
export function authReturnTo(path: string, intent: AuthIntent): string {
  const [base, existing] = path.split("?");
  const params = new URLSearchParams(existing);
  params.set("action", intent);
  return `${base}?${params.toString()}`;
}

/** `/login?next=…` — the same builder for both auth entry points. */
export function authHref(target: "/login" | "/signup", returnTo: string): string {
  return `${target}?next=${encodeURIComponent(returnTo)}`;
}

/**
 * The intent a visitor set out to finish, kept in this browser while they
 * sign in. A link carrying `?action=like` or `?action=save` acts only when
 * this matches it: otherwise anyone could share such a link and every
 * signed-in member who opened it would like or save the part without
 * pressing anything. Kept in `localStorage` (not the session) so a sign-in
 * that finishes in another tab, from an emailed link, still counts.
 */
const REMEMBERED_INTENT_KEY = "drvn:auth-intent";
/** How long a remembered intent stays good: a sign-in, not a visit next week. */
export const REMEMBERED_INTENT_TTL_MS = 30 * 60 * 1000;

type RememberedIntent = { intent: AuthIntent; path: string; at: number };

function pathOnly(path: string): string {
  return path.split(/[?#]/)[0];
}

/** What an intent is about. A page, for most; for a search, the whole
 *  address, because its filters are what is saved. */
function subjectOf(intent: AuthIntent, path: string): string {
  return intent === "save_search" ? path.split("#")[0] : pathOnly(path);
}

/** Notes, as the visitor leaves to sign in, what they were doing and where. */
export function rememberAuthIntent(intent: AuthIntent, returnPath: string, now = Date.now()): void {
  try {
    const entry: RememberedIntent = { intent, path: subjectOf(intent, returnPath), at: now };
    window.localStorage.setItem(REMEMBERED_INTENT_KEY, JSON.stringify(entry));
  } catch {
    // Storage refused (private mode, full): the action just won't resume.
  }
}

/**
 * Whether this page may finish `intent`: true once, when this browser noted
 * it for this page (for a search, these filters) within the last half hour. The note is used up either
 * way it matches, so a reload never acts twice.
 */
export function takeAuthIntent(intent: AuthIntent, path: string, now = Date.now()): boolean {
  try {
    const raw = window.localStorage.getItem(REMEMBERED_INTENT_KEY);
    if (!raw) return false;
    const entry = JSON.parse(raw) as Partial<RememberedIntent>;
    if (entry.intent !== intent || entry.path !== subjectOf(intent, path)) return false;
    window.localStorage.removeItem(REMEMBERED_INTENT_KEY);
    return typeof entry.at === "number" && now - entry.at >= 0 && now - entry.at <= REMEMBERED_INTENT_TTL_MS;
  } catch {
    return false;
  }
}

/** Takes `?action=<intent>` off the address, whether or not it was acted on. */
export function clearActionFromAddress(intent: AuthIntent, path: string): void {
  const url = new URL(window.location.href);
  if (url.pathname === pathOnly(path) && url.searchParams.get("action") === intent) {
    url.searchParams.delete("action");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
}
