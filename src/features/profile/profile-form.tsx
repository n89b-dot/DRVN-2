"use client";

import { useId, useRef, useState } from "react";

import { updateProfile, type ActionState } from "@/app/(product)/garage/actions";
import {
  ActionFooter,
  Avatar,
  Button,
  DialogActions,
  FieldError,
  FormField,
  HiddenField,
  PlainInput,
  ResultNote,
  Select,
  TextField,
  useFieldErrors,
} from "@/components/ui";
import { useRecoverableAction } from "@/features/commerce/use-recoverable-action";
import { COUNTRIES } from "@/lib/geo/regions";
import { useSelectKeepsValue } from "@/lib/hooks/useSelectKeepsValue";
import { uploadImages } from "@/lib/media-upload";

type ProfileLink = { label: string; url: string };

/** A member's profile as its form needs it. */
export type ProfileFormValues = {
  display_name: string;
  headline: string;
  location: string;
  /** A country, never a town: order deadlines read it (PRD 2026-12 §8). */
  country: string | null;
  store_note: string | null;
  avatar_url: string | null;
  links: ProfileLink[];
  /** The loaded profile's updated_at: a save is refused over any other. */
  revision: string;
};

const linkOf = (links: ProfileLink[], label: string) => links.find((l) => l.label === label)?.url ?? "";

/**
 * The one profile form: every field a member can change about how others
 * see them, in one order. The Profile page opens it in a dialog ("Edit
 * profile") and Settings shows it on the page; both post to `updateProfile`.
 *
 * `place` decides only what each place always had around the fields: how
 * wide they run, and whether the result is said in a dialog's foot or a
 * page's save row.
 */
export function ProfileForm({
  userId,
  profile,
  place,
}: {
  /** Whose photo folder an upload goes into. */
  userId: string;
  profile: ProfileFormValues;
  place: "dialog" | "page";
}) {
  // A lost response keeps the form and says so; saving again is safe.
  const [state, action, pending] = useRecoverableAction<ActionState>(updateProfile);
  const [submitted, setSubmitted] = useState(false);
  const saved = submitted && !pending && !state.error;

  // Held in state, so what was typed outlasts a refused save and the reset
  // React gives a form after its action.
  const [draft, setDraft] = useState(() => ({
    display_name: profile.display_name,
    headline: profile.headline,
    location: profile.location,
    country: profile.country ?? "",
    store_note: profile.store_note ?? "",
    link_website: linkOf(profile.links, "website"),
    link_instagram: linkOf(profile.links, "instagram"),
    link_youtube: linkOf(profile.links, "youtube"),
  }));
  // The server's own sentence, under the field before the round trip.
  const fields = useFieldErrors({ words: { display_name: "Display name is required." } });
  const idBase = useId();
  const id = (name: string) => `${idBase}-${name}`;
  const field = (name: keyof typeof draft) => ({
    id: id(name),
    name,
    value: draft[name],
    onChange: (event: { target: { value: string } }) => {
      setDraft((current) => ({ ...current, [name]: event.target.value }));
      setSubmitted(false);
    },
  });
  useSelectKeepsValue(id("country"), draft.country);

  // A photo is sent only once a new one is uploaded here: an empty value
  // leaves the stored photo alone.
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  // Save waits for an upload in flight: sent sooner, it would keep the old
  // photo and still say "Profile saved".
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  async function handleAvatarFile(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setAvatarError(null);
    setUploadingAvatar(true);
    try {
      const { uploaded: done, failed } = await uploadImages({
        files: [file],
        bucket: "avatars",
        pathPrefix: userId,
        maxBytes: 2 * 1024 * 1024,
      });
      if (failed.length) {
        setAvatarError(failed[0].reason);
        return;
      }
      if (done[0]) {
        setUploaded(done[0].url);
        setSubmitted(false);
      }
    } catch {
      setAvatarError("The photo upload was interrupted. Try again.");
    } finally {
      setUploadingAvatar(false);
      if (avatarFileRef.current) avatarFileRef.current.value = "";
    }
  }

  // In a dialog every field runs the dialog's width. On a page a field keeps
  // its 320px cap, except on a phone, where the pane is only a little wider:
  // there every field runs to the same right edge as Save.
  const wide = place === "dialog" ? "max-w-none" : "max-sm:!max-w-none";

  return (
    <form
      {...fields.form}
      action={(fd) => {
        setSubmitted(true);
        return action(fd);
      }}
      className={place === "dialog" ? "mt-4" : "grid"}
    >
      <HiddenField name="avatar_url" value={uploaded ?? ""} />
      <HiddenField name="profile_revision" value={state.revision ?? profile.revision} />
      <FormField id={id("avatar")} label="Avatar" error={avatarError} hint="One photo. A larger photo is made smaller first.">
        <div className="flex items-center gap-4">
          <Avatar size="lg" src={uploaded ?? profile.avatar_url} alt="Your avatar" name={profile.display_name} />
          <Button variant="ghost" onClick={() => avatarFileRef.current?.click()} loading={uploadingAvatar} pendingLabel="Uploading…">
            Change photo
          </Button>
          <PlainInput id={id("avatar")} ref={avatarFileRef} type="file" accept="image/*" hidden onChange={(e) => handleAvatarFile(e.target.files)} />
        </div>
      </FormField>
      <TextField className={wide} label="Display name" required error={fields.errors.display_name} {...field("display_name")} />
      <TextField className={wide} label="Headline" optional placeholder="e.g. B9 S4 owner, slowly going single-turbo" {...field("headline")} />
      <TextField className={wide} label="Location" optional {...field("location")} />
      <Select className={wide} label="Country" optional {...field("country")}>
        <option value="">Not saying</option>
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </Select>
      <TextField
        className={wide}
        label="Store note"
        optional
        maxLength={180}
        placeholder="e.g. Posted within two days, boxed properly."
        hint="One line above your parts: how you pack, when you post. Up to 180 characters."
        {...field("store_note")}
      />
      <TextField className={wide} label="Website" optional placeholder="https://…" {...field("link_website")} />
      <TextField className={wide} label="Instagram" optional placeholder="https://instagram.com/…" {...field("link_instagram")} />
      <TextField className={wide} label="YouTube" optional placeholder="https://youtube.com/…" {...field("link_youtube")} />
      {place === "dialog" ? (
        <>
          <ResultNote error={state.error} ok={saved ? "Profile saved" : null} />
          {/* The Dialog draws its own Close; a second one here doubled it. */}
          <DialogActions>
            <Button type="submit" variant="live" loading={pending} pendingLabel="Saving…" disabled={uploadingAvatar} className="flex-1">
              Save profile
            </Button>
          </DialogActions>
        </>
      ) : (
        <>
          {state.error && (
            <FieldError aria-live="polite" className="mt-3">
              {state.error}
            </FieldError>
          )}
          <ActionFooter status={saved ? { kind: "ok", message: "Profile saved" } : null}>
            <Button type="submit" variant="live" loading={pending} pendingLabel="Saving…" disabled={uploadingAvatar}>
              Save profile
            </Button>
          </ActionFooter>
        </>
      )}
    </form>
  );
}
