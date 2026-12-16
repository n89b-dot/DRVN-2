"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState } from "react";

import { FormStatus, SectionLabel, SwitchRow } from "@/components/ui";
import { NOTIFICATION_PREFS, NOTIFICATION_PREF_GROUPS, prefsWhole, type NotificationPrefKey } from "@/lib/notification-prefs";

import { saveNotificationPrefs } from "./settings-actions";

type Prefs = Record<NotificationPrefKey, boolean>;

/**
 * What reaches you, as switches that save the moment they move (7.2,
 * ruling 4): no Save button. Saves go one after another. Each sends what is
 * saved so far with its own switch changed, built when its turn comes: a
 * save that failed before it is not carried on by the next one. A save that
 * fails puts its switch back and says so.
 */
export function NotificationSwitches({ initial }: { initial: unknown }) {
  const [prefs, setPrefs] = useState<Prefs>(() => prefsWhole(initial));
  const saved = useRef<Prefs>(prefsWhole(initial));
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string; key?: NotificationPrefKey } | null>(null);
  const [saving, setSaving] = useState(0);

  function flip(key: NotificationPrefKey, on: boolean) {
    setPrefs((current) => ({ ...current, [key]: on }));
    setStatus(null);
    setSaving((n) => n + 1);
    queue.current = queue.current.then(async () => {
      let result: { error?: string; ok?: string };
      // What is saved, not what was on screen when the switch moved: an
      // earlier save that failed must not be written by this one.
      const payload = { ...saved.current, [key]: on };
      try {
        result = await saveNotificationPrefs(payload);
      } catch (error) {
        unstable_rethrow(error);
        result = { error: "That didn't save, so the switch is back as it was. Try again." };
      }
      if (result.error) {
        // Only this switch goes back: later changes to others still stand.
        setPrefs((current) => ({ ...current, [key]: saved.current[key] }));
        setStatus({ kind: "error", text: result.error, key });
      } else {
        saved.current = payload;
        setStatus({ kind: "ok", text: "Saved" });
      }
      setSaving((n) => n - 1);
    });
  }

  return (
    <div className="grid gap-6">
      {NOTIFICATION_PREF_GROUPS.map((group) => (
        <section key={group} aria-labelledby={`prefs-${group}`} className="grid">
          <SectionLabel as="h3" id={`prefs-${group}`}>
            {group}
          </SectionLabel>
          {NOTIFICATION_PREFS.filter((p) => p.group === group).map((pref) => (
            <SwitchRow
              key={pref.key}
              id={`pref-${pref.key}`}
              label={pref.label}
              hint={pref.hint}
              checked={prefs[pref.key]}
              onChange={(event) => flip(pref.key, event.target.checked)}
              error={status?.kind === "error" && status.key === pref.key ? status.text : undefined}
            />
          ))}
        </section>
      ))}
      <FormStatus tone="note">
        {saving > 0 ? "Saving…" : status?.kind === "ok" ? "Saved. Each switch saves as you change it." : null}
      </FormStatus>
    </div>
  );
}
