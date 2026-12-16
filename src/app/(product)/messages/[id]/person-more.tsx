"use client";

import { useState } from "react";

import { Icon, Menu, type MenuItem } from "@/components/ui";
import { ReportButton } from "@/features/moderation/report-button";
import { BlockButton } from "@/features/social/block-button";

/**
 * One More beside the person in a conversation: their profile, Report and
 * Block, each a row of the menu. Report and Block open their own dialogs;
 * focus comes back to More when a dialog closes. N54: blocking still lets
 * messages about an order you share go through, and they aren't told.
 */
export function PersonMore({
  personId,
  name,
  username,
  context,
}: {
  personId: string;
  name: string;
  username: string | null;
  /** Where a report was filed from, for the review queue. */
  context: string;
}) {
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const items: MenuItem[] = [
    ...(username ? [{ key: "profile", label: "Profile", href: `/u/${username}` }] : []),
    { key: "report", label: "Report", onSelect: () => setReporting(true) },
    { key: "block", label: "Block", onSelect: () => setBlocking(true) },
  ];
  return (
    <>
      <Menu label={`More about ${name}`} opener={<Icon name="more" />} round form="actions" items={items} />
      <ReportButton
        subjectType="user"
        subjectId={personId}
        subjectLabel={name}
        isLoggedIn
        context={context}
        open={reporting}
        onOpenChange={setReporting}
      />
      <BlockButton memberId={personId} memberName={name} open={blocking} onOpenChange={setBlocking} />
    </>
  );
}
