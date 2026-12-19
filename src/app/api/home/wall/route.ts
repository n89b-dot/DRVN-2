import { readBoundedBody } from "@/lib/bounded-body";
import { homeReadsAhead } from "@/lib/home/read-ahead";
import { readWallsAhead } from "@/lib/home/reads";
import { requireSameOrigin } from "@/lib/http/origin";
import { NO_STORE } from "@/lib/http/page-cache";
import { reportError } from "@/lib/monitoring";
import { RATE_LIMITS, allowAction } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Every answer, a refusal included: private to this member, never kept. */
const HEADERS = { "Cache-Control": NO_STORE, Vary: "Cookie" };
/** The body is `{ "mode": "ahead", "drawn": "car:…" }`: far under this. */
const BODY_MOST = 4096;
const DRAWN_MOST = 200;

const refuse = (status: number, error: string, extra?: Record<string, string>) =>
  Response.json({ error }, { status, headers: { ...HEADERS, ...extra } });

/**
 * Home reads ahead the first parts of each wall its band offers, so a tap
 * answers at once with parts Home already has (docs/plans/2026-12-home-
 * narrows-in-place.md, "How a tap reaches the server"). A Route Handler,
 * not a server action: Next sends a page's server actions one at a time,
 * and reading ahead must never hold a tap's read behind it.
 *
 * The browser names nothing but the mode and, as the address does, the wall
 * it has already drawn, which is left out: who the member is, their cars and
 * who they follow are read from the session. Next's own protections for
 * server actions do not reach a Route Handler, so the origin check, the
 * session, the limit and the errors are this handler's. Off, and not found,
 * unless HOME_READ_AHEAD is on.
 */
export async function POST(request: Request) {
  if (!homeReadsAhead()) return refuse(404, "Not found.");
  const refused = requireSameOrigin(request, HEADERS);
  if (refused) return refused;
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    return refuse(415, "JSON only.");
  const raw = await readBoundedBody(request, BODY_MOST);
  if (raw === null) return refuse(413, "Too large.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return refuse(400, "Not JSON.");
  }
  // The one mode there is, and at most the wall drawn: anything else is refused.
  if (!body || typeof body !== "object" || Array.isArray(body)) return refuse(400, "Not a request.");
  const { mode, drawn = undefined, ...more } = body as { mode?: unknown; drawn?: unknown };
  if (mode !== "ahead" || Object.keys(more).length) return refuse(400, "Not a request.");
  if (drawn !== undefined && (typeof drawn !== "string" || drawn.length > DRAWN_MOST)) return refuse(400, "Not a request.");

  const supabase = await createClient();
  // Verified against the project's signing keys, as Home's actions do.
  const { data: verified } = await supabase.auth.getClaims();
  const viewerId = typeof verified?.claims.sub === "string" && verified.claims.sub ? verified.claims.sub : null;
  if (!viewerId) return refuse(401, "Sign in.");
  if (!(await allowAction(RATE_LIMITS.homeAhead, viewerId)))
    return refuse(429, "Too many.", { "Retry-After": String(RATE_LIMITS.homeAhead.windowSeconds) });

  try {
    return Response.json(await readWallsAhead(supabase, viewerId, { drawn: drawn ?? null, signal: request.signal }), { headers: HEADERS });
  } catch (error) {
    // The member's cars or follows could not be read: no preview, and every
    // tap waits for the server as it would have anyway.
    reportError("[home] read ahead failed", error);
    return refuse(503, "Not now.");
  }
}
