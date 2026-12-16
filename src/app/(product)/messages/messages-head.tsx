import { Alert, SectionLabel, Statement } from "@/components/ui";

/**
 * Messages' head, above the list and the open conversation: the label, then
 * how many people are waiting on a reply, as the page's statement. The
 * h1 on /messages; a `p` on /messages/[id], where the person's name is the
 * h1. A count that could not be read is never said as "Nothing waiting".
 */
export function MessagesHead({ waiting, as }: { waiting: number | null; as: "h1" | "p" }) {
  if (waiting == null) {
    return (
      <header className="mb-6 grid gap-3 pt-4">
        <Statement as={as} size="s">
          Messages
        </Statement>
        <Alert tone="live" title="Couldn't load who's waiting on you">
          Refresh the page to try again.
        </Alert>
      </header>
    );
  }
  return (
    <header className="mb-6 grid gap-2 pt-4">
      <SectionLabel>Messages</SectionLabel>
      <Statement as={as} size="s">
        <strong>{waiting > 0 ? `${waiting} waiting` : "Nothing waiting"}</strong> on you.
      </Statement>
    </header>
  );
}
