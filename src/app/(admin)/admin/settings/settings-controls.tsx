"use client";

import { useActionState } from "react";

import { adminSendTestAlert } from "@/lib/admin/actions";
import { Button, FieldError, RowMeta } from "@/components/ui";

/**
 * The live control on the Settings page beside the theme (ThemeSetting,
 * shared with the member's Settings). Everything else there is
 * deliberately read-only — these are the settings that are actually settable
 * from a browser.
 */

export function TestAlertButton({ configured }: { configured: boolean }) {
  const [state, formAction, pending] = useActionState(adminSendTestAlert, null);
  return (
    <form action={formAction}>
      <Button type="submit" disabled={!configured || pending} title={configured ? undefined : "Set ADMIN_ALERT_WEBHOOK_URL first"}>
        {pending ? "Sending…" : "Send test alert"}
      </Button>
      {state?.ok && <RowMeta tone="ok" className="mt-1">{state.ok}</RowMeta>}
      {state?.error && <FieldError className="mt-1">{state.error}</FieldError>}
    </form>
  );
}
