import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";

import type { Database } from "@/lib/database.types";
import { admin } from "./environment";

it("makes repeated save, like, and follow requests converge and survive a fresh client", async () => {
  const password = `Social-${crypto.randomUUID()}!`;
  const memberResult = await admin.auth.admin.createUser({ email: `social-member-${crypto.randomUUID()}@drvn.test`, password, email_confirm: true });
  const targetResult = await admin.auth.admin.createUser({ email: `social-target-${crypto.randomUUID()}@drvn.test`, password, email_confirm: true });
  if (memberResult.error || targetResult.error) throw memberResult.error ?? targetResult.error;
  const memberId = memberResult.data.user.id;
  const targetId = targetResult.data.user.id;
  const member = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const car = await admin.from("cars").insert({ owner_id: targetId, slug: `social-${crypto.randomUUID()}`, make: "Social target", is_public: true }).select("id").single().throwOnError();
    await member.auth.signInWithPassword({ email: memberResult.data.user.email!, password }).then(({ error }) => { if (error) throw error; });
    // A car is saved and liked; only a member is followed (December 2026).
    const relationships = [
      { kind: "save", type: "car", id: car.data.id },
      { kind: "like", type: "car", id: car.data.id },
      { kind: "follow", type: "profile", id: targetId },
    ] as const;
    for (const { kind, type, id } of relationships) {
      const writes = await Promise.all([
        member.rpc("set_social_relationship", { p_kind: kind, p_target_type: type, p_target_id: id, p_active: true }),
        member.rpc("set_social_relationship", { p_kind: kind, p_target_type: type, p_target_id: id, p_active: true }),
      ]);
      expect(writes.every((result) => !result.error && result.data === true)).toBe(true);
    }

    const fresh = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    await fresh.auth.signInWithPassword({ email: memberResult.data.user.email!, password }).then(({ error }) => { if (error) throw error; });
    expect((await fresh.from("saves").select("target_id").eq("user_id", memberId).eq("target_type", "car").eq("target_id", car.data.id)).data).toHaveLength(1);
    expect((await fresh.from("likes").select("target_id").eq("user_id", memberId).eq("target_type", "car").eq("target_id", car.data.id)).data).toHaveLength(1);
    expect((await fresh.from("follows").select("target_id").eq("follower_id", memberId).eq("target_type", "profile").eq("target_id", targetId)).data).toHaveLength(1);

    for (const { kind, type, id } of relationships) {
      const removals = await Promise.all([
        member.rpc("set_social_relationship", { p_kind: kind, p_target_type: type, p_target_id: id, p_active: false }),
        member.rpc("set_social_relationship", { p_kind: kind, p_target_type: type, p_target_id: id, p_active: false }),
      ]);
      expect(removals.every((result) => !result.error && result.data === false)).toBe(true);
    }
    expect((await fresh.from("saves").select("target_id").eq("user_id", memberId).eq("target_id", car.data.id)).data).toEqual([]);
    expect((await fresh.from("likes").select("target_id").eq("user_id", memberId).eq("target_id", car.data.id)).data).toEqual([]);
    expect((await fresh.from("follows").select("target_id").eq("follower_id", memberId).eq("target_id", targetId)).data).toEqual([]);

    // The database takes a follow of a member only: not a part, and not a
    // car, through the function or straight into the table.
    for (const type of ["listing", "car"]) {
      const invalid = await member.rpc("set_social_relationship", { p_kind: "follow", p_target_type: type, p_target_id: car.data.id, p_active: true });
      expect(invalid.error, type).not.toBeNull();
    }
    const direct = await member.from("follows").insert({ follower_id: memberId, target_type: "car", target_id: car.data.id });
    expect(direct.error).not.toBeNull();
    expect((await fresh.from("follows").select("target_id").eq("follower_id", memberId)).data).toEqual([]);
  } finally {
    await admin.auth.admin.deleteUser(memberId);
    await admin.auth.admin.deleteUser(targetId);
  }
}, 60_000);
