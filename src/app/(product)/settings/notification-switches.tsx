"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState } from "react";

import { FormStatus, SectionLabel, SwitchRow } from "@/components/ui";
import { NOTIFICATION_PREFS, NOTIFICATION_PREF_GROUPS, prefsWhole, type NotificationPrefKey } from "@/lib/notification-prefs";

import { saveNotificationPref } from "./settings-actions";

type Prefs = Record<NotificationPrefKey, boolean>;

/**
 * What reaches you, as switches that save the moment they move (7.2,
 * ruling 4): no Save button. Saves go one after another, and each sends only
 * its own switch, which the database sets on its own (round 9, finding 19):
 * another tab's changes, or a save that failed here, are never written over.
 * A save that fails puts its switch back to what the database last said
 * and says so, beside that switch (round 9, finding 14): only the newest
 * change to a switch decides it, so an older failure never undoes a later
 * change, and one switch's error stays until that switch saves.
 */
export function NotificationSwitches({ initial }: { initial: unknown }) {
  const [prefs, setPrefs] = useState<Prefs>(() => prefsWhole(initial));
  const queue = useRef<Promise<void>>(Promise.resolve());
  // What the database last confirmed for each switch, and each switch's
  // newest change: a save's answer counts for the switch only if it is that.
  const confirmed = useRef<Prefs>(prefsWhole(initial));
  const newest = useRef<Partial<Record<NotificationPrefKey, number>>>({});
  const [errors, setErrors] = useState<Partial<Record<NotificationPrefKey, string>>>({});
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(0);

  function flip(key: NotificationPrefKey, on: boolean) {
    const change = (newest.current[key] ?? 0) + 1;
    newest.current[key] = change;
    setPrefs((current) => ({ ...current, [key]: on }));
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setSaved(false);
    setSaving((n) => n + 1);
    queue.current = queue.current.then(async () => {
      let result: { error?: string; ok?: string };
      try {
        result = await saveNotificationPref(key, on);
      } catch (error) {
        unstable_rethrow(error);
        result = { error: "That didn't save, so the switch is back as it was. Try again." };
      }
      const latest = newest.current[key] === change;
      if (!result.error) {
        confirmed.current[key] = on;
        if (latest) setSaved(true);
      } else if (latest) {
        // Back to what the database last said for this switch alone: later
        // changes to others still stand.
        const was = confirmed.current[key];
        setPrefs((current) => ({ ...current, [key]: was }));
        setErrors((current) => ({ ...current, [key]: result.error }));
      }
      // A failed older change is superseded: the newest decides the switch.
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
              error={errors[pref.key]}
            />
          ))}
        </section>
      ))}
      <FormStatus tone="note">
        {saving > 0 ? "Saving…" : saved ? "Saved. Each switch saves as you change it." : null}
      </FormStatus>
    </div>
  );
}
