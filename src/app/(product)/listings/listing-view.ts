/** A listing with questions waiting and how many. */
export type Asked = { id: string; title: string; count: number };

/**
 * The question alert's sentence and the way to the questions. A part is
 * named only when its waiting questions are all of them; one question is
 * "A buyer", more are "Buyers". With no listing known (the read failed) the
 * way is Notifications, where each question arrived.
 */
export function questionAlert(open: number, asked: Asked[]): { words: string; href: string; button: string } | null {
  if (open <= 0) return null;
  const only = asked.length === 1 && asked[0].count === open ? asked[0] : null;
  const who = open === 1 ? "A buyer asked" : "Buyers asked";
  const words = only ? `${who} about the ${only.title}.` : open === 1 ? `${who} about one of your listings.` : `${who} about your listings.`;
  return { words, href: asked[0] ? `/listings/${asked[0].id}` : "/notifications", button: open === 1 ? "Answer it" : "Answer them" };
}
