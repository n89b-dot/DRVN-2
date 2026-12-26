"use client";

import { useActionState } from "react";

import { Alert, Button, Checkbox, TextArea, TextField, useFieldErrors } from "@/components/ui";
import { submitCopyrightNotice, type CopyrightNoticeState } from "@/features/moderation/copyright-actions";
import { COPYRIGHT_URL_LIMIT } from "@/lib/copyright/notice";

/** The public copyright notice form (R69-dmca). Works signed in or out. */
export function CopyrightForm() {
  const [state, action, pending] = useActionState<CopyrightNoticeState, FormData>(submitCopyrightNotice, null);
  // Each field's line, in the server's own words (`src/lib/copyright/notice.ts`):
  // said here before the round trip, and again by the server if it refuses.
  const fields = useFieldErrors({ words: NOTICE_WORDS });
  const errors = { ...(state?.errors ?? {}), ...fields.errors };

  if (state?.ok) {
    return (
      <Alert role="status" title="Notice received">
        {state.ok}
      </Alert>
    );
  }

  return (
    <form action={action} {...fields.form} className="grid gap-1" aria-label="Copyright notice">
      {state?.error && (
        <Alert tone="live" role="alert" className="mb-4" title="Couldn't send your notice">
          {state.error}
        </Alert>
      )}
      <TextField
        id="copyright-name"
        name="claimant_name"
        label="Your full name"
        autoComplete="name"
        required
        className="max-w-none"
        error={errors.claimant_name}
      />
      <TextField
        id="copyright-holder"
        name="rights_holder"
        label="Rights holder"
        optional
        className="max-w-none"
        hint="If you're sending this for someone else (a client, an employer), who owns the rights."
        error={errors.rights_holder}
      />
      <TextField
        id="copyright-email"
        name="claimant_email"
        label="Email"
        type="email"
        autoComplete="email"
        required
        className="max-w-none"
        hint="We reply here, and may pass it to the member if they dispute the notice."
        error={errors.claimant_email}
      />
      <TextArea
        id="copyright-address"
        name="claimant_address"
        label="Postal address"
        autoComplete="street-address"
        rows={3}
        required
        className="max-w-none"
        error={errors.claimant_address}
      />
      <TextField
        id="copyright-phone"
        name="claimant_phone"
        label="Phone"
        type="tel"
        autoComplete="tel"
        optional
        className="max-w-none"
        error={errors.claimant_phone}
      />
      <TextArea
        id="copyright-work"
        name="work_description"
        label="The work that's being copied"
        rows={4}
        required
        className="max-w-none"
        hint="What it is (a photo, a written description) and where the original is, if it's online."
        error={errors.work_description}
      />
      <TextArea
        id="copyright-urls"
        name="content_urls"
        label="Where it appears on DRVN"
        rows={4}
        required
        className="max-w-none"
        hint={`One link per line, up to ${COPYRIGHT_URL_LIMIT}: a listing, or the photo itself (right-click → copy image address).`}
        error={errors.content_urls}
      />
      <Checkbox
        id="copyright-good-faith"
        name="good_faith"
        value="yes"
        required
        label="I have a good-faith belief that this use isn't authorised by the copyright owner, its agent or the law."
        error={errors.good_faith}
      />
      <Checkbox
        id="copyright-accurate"
        name="accurate_and_authorised"
        value="yes"
        required
        label="The information in this notice is accurate and, under penalty of perjury, I am the owner or authorised to act for the owner."
        error={errors.accurate_and_authorised}
      />
      <TextField
        id="copyright-signature"
        name="signature"
        label="Signature"
        required
        className="max-w-none"
        hint="Type your full name. It counts as your signature on this notice."
        error={errors.signature}
      />
      <Button type="submit" variant="live" loading={pending} pendingLabel="Sending…" className="mt-3 w-full">
        Send notice
      </Button>
    </form>
  );
}

/** The server's own sentences, by field name. */
const NOTICE_WORDS = {
  claimant_name: "Enter your full name.",
  claimant_email: { missing: "Enter an email address we can reply to.", wrong: "Enter an email address we can reply to." },
  claimant_address: "Enter a postal address.",
  work_description: "Describe the work in 10 to 4,000 characters.",
  content_urls: "Add at least one DRVN link where your work appears.",
  good_faith: "This statement is required.",
  accurate_and_authorised: "This statement is required.",
  signature: "Type your full name as your signature.",
};
