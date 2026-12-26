"use client";

import { useState } from "react";

import { Button, Dialog, DialogPanel, DialogTitle } from "@/components/ui";
import { ProfileForm, type ProfileFormValues } from "@/features/profile/profile-form";

/**
 * "Edit profile" on the Profile page: the one profile form, the same one
 * Settings shows, in a dialog.
 */
export function ProfileEditor({ userId, profile }: { userId: string; profile: ProfileFormValues }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button size="s" onClick={() => setOpen(true)}>
        Edit profile
      </Button>

      {/* Shared Dialog primitive: dialog role, Escape, focus trap, scroll
          lock. The panel is at most 85% of the screen's height and scrolls
          inside itself, so the whole form is reachable on a small phone. */}
      <Dialog open={open} onClose={() => setOpen(false)} label="Profile details">
        <DialogPanel className="max-h-[85vh] overflow-y-auto text-left">
          <DialogTitle>Profile details</DialogTitle>
          <ProfileForm place="dialog" userId={userId} profile={profile} />
        </DialogPanel>
      </Dialog>
    </>
  );
}
