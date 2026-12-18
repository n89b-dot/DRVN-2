import { Alert, SectionLabel, Statement } from "@/components/ui";

/**
 * Messages' head, above the list and the open conversation: the label, then
 * how many conversations are unread, as the page's statement. The h1 on
 * /messages; a `p` on /messages/[id], where the person's name is the h1.
 *
 * It says unread, not "waiting on you": offers that wait on the member are
 * Selling's to count, and an open offer beside "Nothing waiting" said two
 * things at once. A count that could not be read is never said as
 * "Nothing unread".
 */
export function MessagesHead({ unread, as }: { unread: number | null; as: "h1" | "p" }) {
  if (unread == null) {
    return (
      <header className="mb-6 grid gap-3 pt-4">
        <Statement as={as} size="m">
          Messages
        </Statement>
        <Alert tone="live" title="Couldn't load what's unread">
          Refresh the page to try again.
        </Alert>
      </header>
    );
  }
  return (
    <header className="mb-6 grid gap-2 pt-4">
      <SectionLabel>Messages</SectionLabel>
      <Statement as={as} size="m">
        {unread > 0 ? (
          <>
            <strong>{unread} unread</strong> {unread === 1 ? "conversation" : "conversations"}.
          </>
        ) : (
          <>
            <strong>Nothing</strong> unread.
          </>
        )}
      </Statement>
    </header>
  );
}
