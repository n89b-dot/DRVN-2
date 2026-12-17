/**
 * What one Save on Manage says (7.2c, ruling 6): the details and what's on
 * the car save together, and it never half-saves in silence. Each half
 * answers on its own; a half with nothing to save is `null`. An answer that
 * was lost is `unsure`: it may have saved, so it is never said to have
 * failed, and saving again is safe.
 */
export type Half = { ok: string } | { error: string; unsure?: boolean } | null;

/**
 * The details' answer. Beyond a half's three, the details can save while
 * the My main car choice that follows them fails or goes unanswered: that
 * is its own answer, so the details are never said to have failed then.
 */
export type DetailsHalf = Half | { ok: string; main: { error: string; unsure?: boolean } };

type Said = { kind: "ok" | "error"; message: string };

export function saveSaid(details: DetailsHalf, lines: Half): Said {
  if (!details && !lines) return { kind: "ok", message: "Nothing has changed since the last save." };

  const failed = (half: Half): half is { error: string; unsure?: boolean } => Boolean(half && "error" in half);
  const mainOff = details && "main" in details ? details.main : null;
  const detailsOff = failed(details) ? details : null;
  const linesOff = failed(lines) ? lines : null;

  if (!detailsOff && !linesOff && !mainOff) {
    // The details' own answer can carry a note (a VIN that couldn't be read).
    const ok = details && "ok" in details ? details.ok : null;
    return { kind: "ok", message: ok && ok !== "Saved." ? ok : "Saved." };
  }

  const parts: string[] = [];
  const unsure = Boolean(detailsOff?.unsure || linesOff?.unsure || mainOff?.unsure);
  // Nothing went through, and that is known for certain.
  const nothing = Boolean(detailsOff && !detailsOff.unsure && linesOff && !linesOff.unsure);

  if (nothing) {
    parts.push(`Nothing saved. The details: ${detailsOff!.error} What's on it: ${linesOff!.error}`);
  } else {
    if (detailsOff?.unsure) parts.push("We couldn't confirm the details saved.");
    else if (detailsOff) parts.push(`The details didn't save: ${detailsOff.error}`);
    else if (mainOff?.unsure) parts.push("The details saved, but we couldn't confirm your main car changed.");
    else if (mainOff) parts.push(`The details saved, but your main car didn't change: ${mainOff.error}`);
    else if (details) parts.push("The details saved.");

    if (linesOff?.unsure) parts.push("We couldn't confirm what's on it saved.");
    else if (linesOff) parts.push(`What's on it didn't save: ${linesOff.error}`);
    else if (lines) parts.push("What's on it saved.");
  }

  if (unsure) parts.push("Save again; it won't be saved twice.");
  parts.push("What you typed is still here.");
  return { kind: "error", message: parts.join(" ") };
}
