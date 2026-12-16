"use client";

import { useEffect, useRef, useState, useTransition } from "react";


import { Alert, AuthIntentDialog, buttonClass, FieldError, Pressable } from "@/components/ui";
import { Icon } from "@/components/ui/icons";
import { cx } from "@/lib/format";

import {
  toggleFollow,
  toggleLike,
  toggleSave,
  type FollowTargetType,
  type SaveTargetType,
} from "./actions";

function toggleClass(active: boolean) {
  // Livesheet: a fired toggle reads as a live state, rest state is a ghost.
  return buttonClass(active ? "live" : "ghost");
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
}: {
  /** `icon` — a bookmark square beside a card's cart square (the same glyph
   *  the engagement strip uses), for places where a worded button would be
   *  the loudest thing on the card. */
  variant?: "button" | "icon";
  targetType: SaveTargetType;
  targetId: string;
  path: string;
  initialSaved: boolean;
  resumeSave?: boolean;
  itemLabel?: string;
  isLoggedIn: boolean;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Signed out, the shared auth-intent dialog explains what the account is
  // for and carries the return path — same pattern as Buy now / Make an offer,
  // rather than a bespoke redirect per button.
  const [askAuth, setAskAuth] = useState(false);

  const resumed = useRef(false);
  useEffect(() => {
    if (!resumeSave || !isLoggedIn || resumed.current) return;
    resumed.current = true;
    const clearIntent = () => {
      const url = new URL(window.location.href);
      if (url.pathname === path.split("?")[0] && url.searchParams.get("action") === "save") {
        url.searchParams.delete("action");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    };
    // An already-saved return also consumes the intent. Otherwise a later
    // deliberate Unsave could be followed by an unintended automatic Save.
    if (initialSaved) { clearIntent(); return; }
    startTransition(async () => {
      try {
        const result = await toggleSave(targetType, targetId, path, true);
        if ("saved" in result) {
          setSaved(result.saved);
          clearIntent();
        }
        else setError("Couldn't save this part. Try again.");
      } catch { setError("Couldn't save this part. Try again."); }
    });
  }, [resumeSave, isLoggedIn, initialSaved, targetType, targetId, path]);

  function onClick() {
    if (!isLoggedIn) {
      setAskAuth(true);
      return;
    }
    const next = !saved;
    setError(null);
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

  return (
    <>
      <Pressable pressFeedback type="button" onClick={onClick} disabled={pending} className={variant === "icon" ? cx("savebtn", saved && "is-on") : toggleClass(saved)} aria-pressed={saved} aria-label={
          itemLabel
            ? `${saved ? "Unsave" : "Save"} ${itemLabel}`
            : variant === "icon"
              ? saved ? "Saved — tap to remove" : "Save"
              : undefined
        } data-tip={variant === "icon" ? (saved ? "Saved" : "Save") : undefined}>
        {variant === "icon" ? <Icon name="bookmark" className="savebtn__ico" /> : saved ? "Saved" : "Save"}
      </Pressable>
      {error && <FieldError as="span" aria-live="polite">{error}</FieldError>}
      <AuthIntentDialog
        open={askAuth}
        onClose={() => setAskAuth(false)}
        intent="save"
        returnPath={path}
      />
    </>
  );
}

/**
 * Like a part, as an icon on its card (PRD M-12). Named for the part it
 * likes, so a screen reader can tell one card's from the next. Signed out it
 * explains, through the shared auth-intent dialog, rather than doing nothing.
 */
export function LikeButton({
  targetId,
  path,
  initialLiked,
  isLoggedIn,
  itemLabel,
}: {
  targetId: string;
  /** The page the like revalidates, and where signing in returns to. */
  path: string;
  initialLiked: boolean;
  isLoggedIn: boolean;
  /** The part's title. */
  itemLabel: string;
}) {
  const [liked, setLiked] = useState(initialLiked);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [askAuth, setAskAuth] = useState(false);

  function onClick() {
    if (!isLoggedIn) {
      setAskAuth(true);
      return;
    }
    const next = !liked;
    setError(null);
    setLiked(next);
    startTransition(async () => {
      try {
        const result = await toggleLike("listing", targetId, path, next);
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
      <Pressable pressFeedback type="button" onClick={onClick} disabled={pending} className={cx("likebtn", liked && "is-on")} aria-pressed={liked} aria-label={`Like ${itemLabel}`} data-tip={liked ? "Liked" : "Like"}>
        <Icon name="heart" className="likebtn__ico" />
      </Pressable>
      {error && <FieldError as="span" aria-live="polite">{error}</FieldError>}
      <AuthIntentDialog open={askAuth} onClose={() => setAskAuth(false)} intent="like" returnPath={path} />
    </>
  );
}

/**
 * A like asked for while signed out, finished on the part page after signing
 * in (`?action=like`, which a Like on a card sends there). Once, and the
 * intent is used up, so a reload or a later unlike never likes it again. A
 * like is set, not toggled, so a part already liked stays liked. The part
 * page has no Like button, so this says it was done.
 */
export function ResumeLike({
  targetId,
  path,
  resume,
  isLoggedIn,
  itemLabel,
}: {
  targetId: string;
  /** The part page's own address, as the card sent it. */
  path: string;
  /** The page was opened with `action=like`. The page draws this whenever a
   *  like could be resumed and passes this, as SaveButton takes `resumeSave`:
   *  the like's own save refreshes the page without `action`, and a piece
   *  drawn only while it is there would go, and its message with it. */
  resume: boolean;
  isLoggedIn: boolean;
  itemLabel: string;
}) {
  const [state, setState] = useState<"waiting" | "liked" | "failed">("waiting");
  const resumed = useRef(false);
  useEffect(() => {
    if (!resume || !isLoggedIn || resumed.current) return;
    resumed.current = true;
    const clearIntent = () => {
      const url = new URL(window.location.href);
      if (url.pathname === path.split("?")[0] && url.searchParams.get("action") === "like") {
        url.searchParams.delete("action");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    };
    toggleLike("listing", targetId, path, true)
      .then((result) => {
        if ("liked" in result) {
          clearIntent();
          setState("liked");
        } else setState("failed");
      })
      .catch(() => setState("failed"));
  }, [resume, isLoggedIn, targetId, path]);

  if (state === "waiting") return null;
  return (
    <Alert
      tone={state === "liked" ? "ok" : "warn"}
      role="status"
      title={state === "liked" ? `You liked ${itemLabel}.` : "Couldn't like this part."}
    >
      {state === "liked" ? null : "Try again from its card on the Marketplace."}
    </Alert>
  );
}

export function FollowButton({
  targetType,
  targetId,
  path,
  initialFollowing,
  isLoggedIn,
  labels = ["Follow", "Following"],
}: {
  targetType: FollowTargetType;
  targetId: string;
  path: string;
  initialFollowing: boolean;
  isLoggedIn: boolean;
  labels?: [string, string];
}) {
  const [following, setFollowing] = useState(initialFollowing);
  const [pending, startTransition] = useTransition();
  const [askAuth, setAskAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    if (!isLoggedIn) {
      setAskAuth(true);
      return;
    }
    const next = !following;
    setError(null);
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
      <Pressable pressFeedback type="button" onClick={onClick} disabled={pending} className={toggleClass(following)} aria-pressed={following}>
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
