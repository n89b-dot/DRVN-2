import { readCents } from "@/lib/money";

import type { ListingAgentLimits, ListingDraft } from "./sell-form";
import type { SellState } from "./actions";

/** One read of a listing and its agent. The form's values, the version its
 *  next save expects and the agent stamp it sends back always come from the
 *  same one (second review, finding 3): a newer version or stamp beside
 *  older values would have the save put the older values back. */
export type EditSnapshot = {
  listing: ListingDraft;
  agentStamp: string | null;
  listingAgent: ListingAgentLimits | null;
};

/** A save this form made and knows committed. */
export type SavedEdit = {
  version: string;
  /** The agent as the save left it; absent when it didn't say. */
  agentStamp?: string;
  /** The agent choice it sent, or null when it sent none. */
  agent: { on: boolean; targetCents: number | null; style: string } | null;
  said: SellState;
};

/** What the form is in the middle of. */
export type EditWork = {
  /** A save is on its way. */
  busy: boolean;
  /** Something was changed since the form was drawn or last saved. */
  edited: boolean;
  /** A save was sent and may have committed; it is asked about first. */
  unsettled: boolean;
  saved: SavedEdit | null;
};

export const NO_WORK: EditWork = { busy: false, edited: false, unsettled: false, saved: null };

/** The choices a form sent, to compare with the agent read back. */
export function agentSent(formData: FormData): SavedEdit["agent"] {
  if (formData.get("agent_present") !== "1") return null;
  const target = String(formData.get("agent_target") ?? "").trim();
  return {
    on: formData.get("agent_on") === "on",
    targetCents: target ? readCents(target) : null,
    style: String(formData.get("agent_style") ?? "balanced"),
  };
}

const older = (a: string | undefined, b: string | undefined) => Boolean(a && b && Date.parse(a) < Date.parse(b));

function sameAgent(read: ListingAgentLimits | null, sent: SavedEdit["agent"]): boolean {
  if (!sent) return false;
  if (!sent.on || !read) return !sent.on && !read;
  return read.targetCents === sent.targetCents && read.style === sent.style;
}

/** Everything the form holds about the listing, without its version: a view
 *  counted on the listing moves the version and nothing the seller sees. */
const held = ({ listing }: EditSnapshot) => JSON.stringify({ ...listing, updated_at: null });

/**
 * What to do with a listing read again while its form is open.
 *   keep     nothing new, or not the moment: a save is on its way or unanswered
 *   adopt    the form's values already say this: its own save read back, or
 *            only the version moved. Values stay, version and stamp move together
 *   replace  it changed and the form was not touched: draw the whole form again
 *   moved    it changed under unsaved work: keep the work, save nothing until
 *            the seller reloads
 */
export function refreshedEdit(shown: EditSnapshot, read: EditSnapshot, work: EditWork): "keep" | "adopt" | "replace" | "moved" {
  const versionMoved = read.listing.updated_at !== shown.listing.updated_at;
  // An agent that couldn't be read is not an agent that changed.
  const stampMoved = read.agentStamp !== null && read.agentStamp !== shown.agentStamp;
  if (!versionMoved && !stampMoved) return "keep";
  if (work.busy || older(read.listing.updated_at, shown.listing.updated_at) || older(read.listing.updated_at, work.saved?.version)) return "keep";
  const { saved } = work;
  if (
    saved &&
    read.listing.updated_at === saved.version &&
    (!stampMoved || (saved.agentStamp ? read.agentStamp === saved.agentStamp : sameAgent(read.listingAgent, saved.agent)))
  ) {
    return "adopt";
  }
  if (work.unsettled) return "keep";
  // The same listing, drawn when its agent couldn't be read: such a form
  // leaves the agent alone, so there is nothing to lose by carrying on.
  if (!versionMoved && shown.agentStamp === null && work.edited) return "keep";
  if (!stampMoved && held(read) === held(shown)) return "adopt";
  return work.edited ? "moved" : "replace";
}
