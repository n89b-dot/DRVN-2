"use client";

import type { ComponentProps } from "react";

import { ActionDialog as ConfirmedAction } from "@/components/commerce";

import { announceAdminAction } from "./admin-action-toast";

export type { ActionField } from "@/components/commerce";

const RECONCILE = { when: /reconcil/i, href: "/admin/audit#pending", label: "Pending operations →" };

/**
 * The console's ActionDialog: the shared one, with the console's toast when
 * an action is done, and its follow-up for a money action whose outcome is
 * unknown (Audit log → Needs reconciliation).
 */
export function ActionDialog(props: Omit<ComponentProps<typeof ConfirmedAction>, "onDone" | "uncertainMessage" | "errorLink">) {
  return (
    <ConfirmedAction
      {...props}
      onDone={announceAdminAction}
      uncertainMessage="We couldn't confirm whether this ran, so it isn't offered again here: reload the console before trying again. A provider action (refund, transfer) whose outcome stays unknown is listed under Audit log → Needs reconciliation."
      errorLink={RECONCILE}
    />
  );
}
