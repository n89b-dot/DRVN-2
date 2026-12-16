/**
 * What one Save on Manage says (7.2c, ruling 6): the details and what's on
 * the car save together, and it never half-saves in silence. Each half
 * answers on its own; a half with nothing to save is `null`.
 */
export type Half = { ok: string } | { error: string; unsure?: boolean } | null;

export function saveSaid(details: Half, lines: Half): { kind: "ok" | "error"; message: string } {
  const failed = (half: Half): half is { error: string; unsure?: boolean } => Boolean(half && "error" in half);
  if (!details && !lines) return { kind: "ok", message: "Nothing has changed since the last save." };
  if (failed(details) && failed(lines)) {
    return { kind: "error", message: `Nothing saved. The details: ${details.error} What's on it: ${lines.error} Everything you typed is still here.` };
  }
  if (failed(details)) {
    return {
      kind: "error",
      message: lines ? `What's on it saved, but the details didn't: ${details.error} What you typed is still here.` : details.error,
    };
  }
  if (failed(lines) && lines.unsure) {
    // The answer was lost: it may have saved. Saving again is safe.
    return {
      kind: "error",
      message: `${details ? "The details saved, but we" : "We"} couldn't confirm what's on it saved. Save again; it won't be saved twice. Your lines are still here.`,
    };
  }
  if (failed(lines)) {
    return {
      kind: "error",
      message: details
        ? `The details saved, but what's on it didn't: ${lines.error} Your lines are still here.`
        : `What's on it didn't save: ${lines.error} Your lines are still here.`,
    };
  }
  // The details' own answer can carry a note (a VIN that couldn't be read).
  return { kind: "ok", message: details && details.ok !== "Saved." && details.ok ? details.ok : "Saved." };
}
