"use client";

import { useEffect, useRef, useState, useTransition } from "react";


import { AuthIntentDialog, buttonClass, FieldError, Pressable } from "@/components/ui";
import { Icon } from "@/components/ui/icons";
import { clearActionFromAddress, takeAuthIntent } from "@/lib/auth-intent";
import { cx } from "@/lib/format";

import {
  toggleFollow,
  toggleLike,
  toggleSave,
  type FollowTargetType,
  type LikeTargetType,
  type SaveTargetType,
} from "./actions";

/** What a save or a like is about, in the words its messages use. */
const NOUN: Record<SaveTargetType, string> = { listing: "part", car: "car", profile: "member" };

function toggleClass(active: boolean) {
  // Livesheet: a fired toggle reads as a live state, rest state is a ghost.
  return buttonClass(active ? "live" : "ghost");
}

/** Tells `report` of each change to `value` after it was first drawn, the
 *  member's own or a failed one put back. Never of the value it was drawn with. */
function useReport(value: boolean, drawn: boolean, report: ((value: boolean) => void) | undefined) {
  const last = useRef(drawn);
  const told = useRef(report);
  useEffect(() => {
    told.current = report;
  });
  useEffect(() => {
    if (value === last.current) return;
    last.current = value;
    told.current?.(value);
  }, [value]);
}

export function SaveButton({
  targetType,
  targetId,
  path,
  initialSaved,
  isLoggedIn,
  resumeSave = false,
  itemLabel,
  variant = "button",
  removeOnly = false,
  onSaved,
}: {
  /** `icon` — a bookmark square beside a card's cart square (the same glyph
   *  the engagement strip uses), for places where a worded button would be
   *  the loudest thing on the card. `round` — the same bookmark in a grey
   *  circle, beside Like on the part page's price. */
  variant?: "button" | "icon" | "round";
  targetType: SaveTargetType;
  targetId: string;
  path: string;
  initialSaved: boolean;
  resumeSave?: boolean;
  itemLabel?: string;
  isLoggedIn: boolean;
  /** Review finding 21: a part that has gone (sold, held, off sale) can't
   *  be saved, but an existing save can still be removed. The button only
   *  removes, never saves, and is gone once the save is. */
  removeOnly?: boolean;
  /** Told whenever what the button shows changes from what it was drawn
   *  with, so a page that draws the part again (Home's preview) draws it so. */
  onSaved?: (saved: boolean) => void;
}) {
  const [saved, setSaved] = useState(initialSaved);
  useReport(saved, initialSaved, onSaved);
  // Give (DESIGN.md): the mark springs in when the member turns it on, never
  // when a page draws it already on.
  const [turned, setTurned] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Signed out, the shared auth-intent dialog explains what the account is
  // for and carries the return path — same pattern as Buy now / Make an offer,
  // rather than a bespoke redirect per button.
  const [askAuth, setAskAuth] = useState(false);

  const resumed = useRef(false);
  useEffect(() => {
    if (!resumeSave || removeOnly || !isLoggedIn || resumed.current) return;
    resumed.current = true;
    // The address's `?action=save` goes whatever happens next, so a reload
    // never acts. It saves only for the visitor who pressed Save and went to
    // sign in (this browser noted it): a shared link with `?action=save`
    // does nothing for anyone else.
    clearActionFromAddress("save", path);
    const noted = takeAuthIntent("save", path);
    // An already-saved return also consumes the intent. Otherwise a later
    // deliberate Unsave could be followed by an unintended automatic Save.
    if (!noted || initialSaved) return;
    startTransition(async () => {
      try {
        const result = await toggleSave(targetType, targetId, path, true);
        if ("saved" in result) setSaved(result.saved);
        else setError(`Couldn't save this ${NOUN[targetType]}. Try again.`);
      } catch { setError(`Couldn't save this ${NOUN[targetType]}. Try again.`); }
    });
  }, [resumeSave, removeOnly, isLoggedIn, initialSaved, targetType, targetId, path]);

  function onClick() {
    if (removeOnly && !saved) return;
    if (!isLoggedIn) {
      setAskAuth(true);
      return;
    }
    const next = removeOnly ? false : !saved;
    setError(null);
    setTurned(true);
    startTransition(async () => {
      try {
        const result = await toggleSave(targetType, targetId, path, next);
        if ("saved" in result) setSaved(result.saved);
        else setError(result.error === "login" ? "Sign in again to save this." : result.error);
      } catch {
        setError("Couldn't update that. Try again.");
      }
    });
  }

  // Removed: there is nothing left to do here (a new save isn't offered).
  if (removeOnly && !saved) return null;

  return (
    <>
      <Pressable pressFeedback type="button" onClick={onClick} disabled={pending} data-turned={turned && saved && variant !== "button" ? "" : undefined} className={variant === "button" ? toggleClass(saved) : cx("savebtn", variant === "round" && "savebtn--round", saved && "is-on")} aria-pressed={saved} aria-label={
          itemLabel
            ? `${saved ? "Unsave" : "Save"} ${itemLabel}`
            : variant !== "button"
              ? saved ? "Saved — tap to remove" : "Save"
              : undefined
        } data-tip={variant !== "button" ? (saved ? "Saved" : "Save") : undefined}>
        {variant !== "button" ? (
          <Icon name="bookmark" className="savebtn__ico" />
        ) : saved ? (
          <>
            {/* Tick: saved in front of the member, said in place. */}
            {turned && <Icon name="check" className="tick" />}
            Saved
          </>
        ) : (
          "Save"
        )}
      </Pressable>
      {error && <FieldError as="span" aria-live="polite">{error}</FieldError>}
      <AuthIntentDialog
        open={askAuth}
        onClose={() => setAskAuth(false)}
        intent="save"
        returnPath={path}
        subject={targetType === "car" ? "car" : targetType === "listing" ? "part" : undefined}
      />
    </>
  );
}

/**
 * Like a part (PRD M-12): a heart on its card, and a round grey button
 * beside Save on its page. Named for the part it likes, so a screen reader
 * can tell one card's from the next. Signed out it explains, through the
 * shared auth-intent dialog, rather than doing nothing.
 *
 * A like asked for while signed out finishes on the part page after signing
 * in (`?action=like`, which the dialog sends there): this button is filled
 * once, and the intent is used up, so a reload or a later unlike never likes
 * it again. A like is set, not toggled, so a part already liked stays liked.
 * It acts only for the visitor who pressed Like and went to sign in (this
 * browser noted it); a shared link with `?action=like` likes nothing.
 */
export function LikeButton({
  targetType = "listing",
  targetId,
  path,
  initialLiked,
  isLoggedIn,
  itemLabel,
  resumeLike = false,
  variant = "card",
  onLiked,
}: {
  /** What is liked: a part (the default) or a car (W-9). A member is
   *  followed, never liked. */
  targetType?: LikeTargetType;
  targetId: string;
  /** The page the like revalidates, and where signing in returns to. */
  path: string;
  initialLiked: boolean;
  isLoggedIn: boolean;
  /** The part's title, or the car's year make model. */
  itemLabel: string;
  /** The page was opened with `action=like`. Pass it whatever the address
   *  says later: the like's own save refreshes the page without `action`. */
  resumeLike?: boolean;
  /** `card` — a line heart on the card's text edge; `round` — the heart in a
   *  grey circle, beside Save on the part page's price. */
  variant?: "card" | "round";
  /** Told whenever what the button shows changes from what it was drawn with. */
  onLiked?: (liked: boolean) => void;
}) {
  const [liked, setLiked] = useState(initialLiked);
  useReport(liked, initialLiked, onLiked);
  // The heart springs in when the member likes, never when it is drawn liked.
  const [turned, setTurned] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [askAuth, setAskAuth] = useState(false);

  const resumed = useRef(false);
  useEffect(() => {
    if (!resumeLike || !isLoggedIn || resumed.current) return;
    resumed.current = true;
    clearActionFromAddress("like", path);
    if (!takeAuthIntent("like", path) || initialLiked) return;
    startTransition(async () => {
      try {
        const result = await toggleLike(targetType, targetId, path, true);
        if ("liked" in result) setLiked(result.liked);
        else {
          setLiked(false);
          setError(`Couldn't like this ${NOUN[targetType]}. Try again.`);
        }
      } catch {
        setLiked(false);
        setError(`Couldn't like this ${NOUN[targetType]}. Try again.`);
      }
    });
  }, [resumeLike, isLoggedIn, initialLiked, targetType, targetId, path]);

  function onClick() {
    if (!isLoggedIn) {
      setAskAuth(true);
      return;
    }
    const next = !liked;
    setError(null);
    setLiked(next);
    setTurned(true);
    startTransition(async () => {
      try {
        const result = await toggleLike(targetType, targetId, path, next);
        if ("liked" in result) setLiked(result.liked);
        else {
          setLiked(!next);
          setError(result.error === "login" ? "Sign in again to like this." : "Couldn't update that like. Try again.");
        }
      } catch {
        setLiked(!next);
        setError("Couldn't update that like. Try again.");
      }
    });
  }

  return (
    <>
      <Pressable pressFeedback type="button" onClick={onClick} disabled={pending} data-turned={turned && liked ? "" : undefined} className={cx("likebtn", variant === "round" && "likebtn--round", liked && "is-on")} aria-pressed={liked} aria-label={`Like ${itemLabel}`} data-tip={liked ? "Liked" : "Like"}>
        <Icon name="heart" className="likebtn__ico" />
      </Pressable>
      {error && <FieldError as="span" aria-live="polite">{error}</FieldError>}
      <AuthIntentDialog open={askAuth} onClose={() => setAskAuth(false)} intent="like" returnPath={path} subject={targetType === "car" ? "car" : "part"} />
    </>
  );
}

/**
 * Follow a member. Signed out it explains, through the shared auth-intent
 * dialog, and the follow finishes on this page after signing in
 * (`?action=follow`, which the dialog sends back here): once, and only for
 * the visitor who pressed Follow and went to sign in (this browser noted
 * it), as a like and a save do. A follow is set, not toggled, so a member
 * already followed stays followed.
 */
export function FollowButton({
  targetType,
  targetId,
  path,
  initialFollowing,
  isLoggedIn,
  resumeFollow = false,
  labels = ["Follow", "Following"],
  primary = false,
}: {
  /** The page's one black button (a profile's head): black until followed,
   *  then grey. Also a list of members already followed (Saved), so the
   *  list is quiet and the one let go of stands out. Without it, grey until
   *  followed, then black (a row of suggestions). */
  primary?: boolean;
  targetType: FollowTargetType;
  targetId: string;
  path: string;
  initialFollowing: boolean;
  isLoggedIn: boolean;
  /** The page was opened with `action=follow`. */
  resumeFollow?: boolean;
  labels?: [string, string];
}) {
  const [following, setFollowing] = useState(initialFollowing);
  // Tick: a follow made in front of the member is said with a tick.
  const [turned, setTurned] = useState(false);
  const [pending, startTransition] = useTransition();
  const [askAuth, setAskAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resumed = useRef(false);
  useEffect(() => {
    if (!resumeFollow || !isLoggedIn || resumed.current) return;
    resumed.current = true;
    clearActionFromAddress("follow", path);
    if (!takeAuthIntent("follow", path) || initialFollowing) return;
    startTransition(async () => {
      try {
        const result = await toggleFollow(targetType, targetId, path, true);
        if ("following" in result) setFollowing(result.following);
        else setError("Couldn't follow this member. Try again.");
      } catch {
        setError("Couldn't follow this member. Try again.");
      }
    });
  }, [resumeFollow, isLoggedIn, initialFollowing, targetType, targetId, path]);

  function onClick() {
    if (!isLoggedIn) {
      setAskAuth(true);
      return;
    }
    const next = !following;
    setError(null);
    setTurned(true);
    startTransition(async () => {
      try {
        const result = await toggleFollow(targetType, targetId, path, next);
        if ("following" in result) setFollowing(result.following);
        else setError(result.error === "login" ? "Sign in again to follow this." : result.error);
      } catch {
        setError("Couldn't update that. Try again.");
      }
    });
  }

  return (
    <>
      <Pressable pressFeedback type="button" onClick={onClick} disabled={pending} className={primary ? buttonClass(following ? "ghost" : "live") : toggleClass(following)} aria-pressed={following}>
        {following && turned && <Icon name="check" className="tick" />}
        {following ? labels[1] : labels[0]}
      </Pressable>
      {error && <FieldError as="span" aria-live="polite">{error}</FieldError>}
      <AuthIntentDialog
        open={askAuth}
        onClose={() => setAskAuth(false)}
        intent="follow"
        returnPath={path}
      />
    </>
  );
}
