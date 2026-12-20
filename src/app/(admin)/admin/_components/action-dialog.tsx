"use client";

import type { ComponentProps } from "react";

import { ActionDialog as ConfirmedAction } from "@/components/commerce";

import { announceAdminAction } from "./admin-action-toast";
import { useCanAct } from "./console-frame";

export type { ActionField } from "@/components/commerce";

const RECONCILE = { when: /reconcil/i, href: "/admin/audit#pending", label: "Pending operations →" };

/**
 * The console's ActionDialog: the shared one, with the console's toast when
 * an action is done, and its follow-up for a money action whose outcome is
 * unknown (Audit log → Needs reconciliation). A view-only login doesn't see
 * it at all; the action still refuses it on the server.
 */
export function ActionDialog(props: Omit<ComponentProps<typeof ConfirmedAction>, "onDone" | "uncertainMessage" | "errorLink">) {
  const canAct = useCanAct();
  if (!canAct) return null;
  return (
    <ConfirmedAction
      {...props}
      onDone={announceAdminAction}
      uncertainMessage="We couldn't confirm whether this ran, so it isn't offered again here: reload the console before trying again. A provider action (refund, transfer) whose outcome stays unknown is listed under Audit log → Needs reconciliation."
      errorLink={RECONCILE}
    />
  );
}
