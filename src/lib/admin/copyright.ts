import "server-only";

import type { Database } from "@/lib/database.generated";

import { adminReadClient } from "./guard";

export type CopyrightNoticeRow = Database["public"]["Tables"]["copyright_notices"]["Row"];

export const COPYRIGHT_PAGE_SIZE = 25;

/**
 * Copyright notices for Admin → Copyright (R69-dmca): open ones oldest first
 * (each is a rights holder waiting), closed ones newest first. Read through
 * the console's gate, like every other console read: the notices hold the
 * claimants' names and contact details.
 */
export async function getCopyrightNotices(
  scope: "open" | "closed",
  page = 0
): Promise<{ rows: CopyrightNoticeRow[]; total: number; hasMore: boolean }> {
  const from = Math.max(0, page) * COPYRIGHT_PAGE_SIZE;
  const admin = await adminReadClient();
  let query = admin
    .from("copyright_notices")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: scope === "open" })
    .range(from, from + COPYRIGHT_PAGE_SIZE - 1);
  query = scope === "open" ? query.eq("status", "received") : query.neq("status", "received");
  const { data, count, error } = await query;
  if (error) throw new Error("Copyright notices unavailable");
  const total = count ?? 0;
  return { rows: data ?? [], total, hasMore: from + (data?.length ?? 0) < total };
}
