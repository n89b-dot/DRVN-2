"use client";

import { useState, useTransition } from "react";

import { markAllNotificationsRead } from "./actions";
import { Button, FieldError } from "@/components/ui";

export function MarkAllRead() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function markAll() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await markAllNotificationsRead();
        if ("error" in result) setError(result.error);
      } catch {
        setError("Couldn't mark notifications as read. Try again.");
      }
    });
  }

  return (
    <div>
      <Button variant="quiet" type="button" disabled={pending} onClick={markAll}>
        {pending ? "Clearing…" : "Mark all as read"}
      </Button>
      {error && <FieldError aria-live="polite" className="mt-2">{error}</FieldError>}
    </div>
  );
}
