"use client";

import { useActionState, useState } from "react";

import { ActionFooter, Button, FieldError, FieldRow, HiddenField, Select, TextArea, TextField, TextLink } from "@/components/ui";
import { COUNTRIES } from "@/lib/geo/regions";

import { updateProfile, type ActionState } from "../garage/actions";
import type { SettingsProfile } from "./settings-data";

/** What other members see on your profile and beside your parts. */
export function ProfileForm({ profile }: { profile: SettingsProfile }) {
  const linkValue = (label: string) => profile.links.find((l) => l.label === label)?.url ?? "";
  const [state, action, pending] = useActionState<ActionState, FormData>(updateProfile, {});
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState(() => ({
    display_name: profile.display_name,
    headline: profile.headline,
    location: profile.location,
    // A country, never a town: order deadlines read it (PRD 2026-12 §8).
    country: profile.country ?? "",
    store_note: profile.store_note ?? "",
    bio: profile.bio,
    link_website: linkValue("website"),
    link_instagram: linkValue("instagram"),
    link_youtube: linkValue("youtube"),
  }));
  const field = (name: keyof typeof draft) => ({
    name,
    value: draft[name],
    onChange: (event: { target: { value: string } }) => {
      setDraft((current) => ({ ...current, [name]: event.target.value }));
      setSaved(false);
    },
  });

  // On a phone the pane is a little wider than a field's 320px cap: every
  // field runs to the same right edge as Bio and Save there.
  const fill = "max-sm:!max-w-none";

  return (
    <form
      action={(fd) => {
        setSaved(true);
        action(fd);
      }}
      className="grid"
    >
      <HiddenField name="profile_revision" value={state.revision ?? profile.revision} />
      {profile.username ? (
        <p className="mb-4">
          <TextLink tone="quiet" href={`/u/${profile.username}`}>
            See your profile as others do →
          </TextLink>
        </p>
      ) : null}
      <TextField id="profile-display_name" className={fill} label="Display name" required {...field("display_name")} />
      <TextField id="profile-headline" className={fill} label="Headline" optional placeholder="e.g. B9 S4 owner, slowly going single-turbo" {...field("headline")} />
      <TextField id="profile-location" className={fill} label="Location" optional {...field("location")} />
      <Select id="profile-country" className={fill} label="Country" {...field("country")}>
        <option value="">Not saying</option>
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </Select>
      <TextField
        id="profile-store_note"
        className={fill}
        label="Store note"
        optional
        maxLength={180}
        placeholder="e.g. Posted within two days, boxed properly."
        hint="One line above your parts: how you pack, when you post. Up to 180 characters."
        {...field("store_note")}
      />
      <TextArea id="profile-bio" label="Bio" optional rows={3} {...field("bio")} />
      <TextField id="profile-link_website" className={fill} label="Website" optional placeholder="https://…" {...field("link_website")} />
      <FieldRow>
        <TextField id="profile-link_instagram" className={fill} label="Instagram" optional placeholder="https://instagram.com/…" fieldClassName="!mb-0" {...field("link_instagram")} />
        <TextField id="profile-link_youtube" className={fill} label="YouTube" optional placeholder="https://youtube.com/…" fieldClassName="!mb-0" {...field("link_youtube")} />
      </FieldRow>
      {state.error && (
        <FieldError aria-live="polite" className="mt-3">
          {state.error}
        </FieldError>
      )}
      <ActionFooter status={saved && !pending && !state.error ? { kind: "ok", message: "Profile saved" } : null}>
        <Button type="submit" variant="live" loading={pending} pendingLabel="Saving…">
          Save profile
        </Button>
      </ActionFooter>
    </form>
  );
}
