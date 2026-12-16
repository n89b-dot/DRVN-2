import { NextResponse, type NextRequest } from "next/server";

import { requireSameOrigin } from "@/lib/http/origin";
import { createClient } from "@/lib/supabase/server";

/**
 * Sign out from anywhere. The shell's menu posts here (a plain form, so it
 * works before hydration and from a shared component that can't import a
 * route's server action). POST only: a GET would let any page log you out.
 */
export async function POST(request: NextRequest) {
  // Another site's page must not be able to sign a member out.
  const refused = requireSameOrigin(request, { "Cache-Control": "no-store" });
  if (refused) return refused;
  const supabase = await createClient();
  await supabase.auth.signOut();
  // signed_out: the sign-in page forgets what this browser kept for the member (6.3e).
  // A relative address: the server's own idea of its host (request.url) can
  // differ from the one the browser used, and the page's form-action policy
  // then blocks the redirect, so sign-out never arrives.
  return new NextResponse(null, { status: 303, headers: { Location: "/login?signed_out=1", "Cache-Control": "no-store" } });
}
