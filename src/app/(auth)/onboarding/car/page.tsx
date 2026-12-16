import { redirect } from "next/navigation";

import { onboardingPath, safeRedirectPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

import { OnboardingCar } from "./onboarding-car";

export const metadata = { title: "Your car - DRVN" };

/**
 * Onboarding's second step (7.2, PRD F-3): what do you drive? Adding the car
 * is the garage's own `createCar`; skipping goes on to where the member was
 * headed, or Home. Reached once the handle is set; without one, step 1.
 */
export default async function OnboardingCarPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeRedirectPath((await searchParams).next, "") || undefined;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  const { data: profile } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
  if (!profile?.username) redirect(onboardingPath(next));
  return <OnboardingCar next={next} />;
}
