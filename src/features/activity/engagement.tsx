import { CursorPagination, Message } from "@/components/ui";

import { ACTIVITY_EMOJIS } from "./constants";

export type ReactionState = Record<string, { count: number; reacted: boolean }>;
export type CommentView = {
  id: string;
  authorName: string;
  initials: string;
  body: string;
  date: string;
  /** The viewer wrote it, or wrote the post it's under. */
  canDelete?: boolean;
  /** The viewer wrote it. */
  mine?: boolean;
};

/**
 * The replies and reactions under a post, read-only. Posting is off
 * (December 2026): nobody can reply, react, delete a reply or report one, so
 * this shows what was said and nothing that changes it. It goes with the
 * post pages.
 */
export function ActivityEngagement({
  reactions,
  comments,
  replyCount = comments.length,
  earlierRepliesHref = null,
  latestRepliesHref = null,
}: {
  reactions: ReactionState;
  /** One page of replies, oldest first. */
  comments: CommentView[];
  /** Every reply on the post, not just this page. */
  replyCount?: number;
  /** The page of replies before these; null when these reach the first. */
  earlierRepliesHref?: string | null;
  /** Back to the newest replies, when this is an earlier page. */
  latestRepliesHref?: string | null;
}) {
  const reacted = ACTIVITY_EMOJIS.filter((emoji) => (reactions[emoji]?.count ?? 0) > 0);
  if (comments.length === 0 && reacted.length === 0) return null;

  return (
    <div id="replies" className="mt-10 border-t border-[color:var(--rule-mid)] pt-6">
      {/* A busy post's replies come a page at a time (N56): the count is
          every reply, and earlier ones are a link away. */}
      {replyCount > comments.length && (
        <p className="microlabel mb-3">
          {replyCount} replies · showing {comments.length}
        </p>
      )}
      <CursorPagination
        className="!mt-0 mb-4"
        label="Replies"
        newestHref={latestRepliesHref}
        olderHref={earlierRepliesHref}
        newestLabel="← Latest replies"
        olderLabel="Earlier replies →"
      />
      {comments.length > 0 && (
        <div className="mb-6 grid gap-4">
          {comments.map((comment) => (
            <Message
              key={comment.id}
              className="!py-2"
              who={
                <>
                  {comment.authorName}{" "}
                  <span className="normal-case tracking-normal">· {comment.date}</span>
                </>
              }
              body={comment.body}
            />
          ))}
        </div>
      )}

      {reacted.length > 0 && (
        <ul className="reactrow" aria-label="Reactions to this update">
          {reacted.map((emoji) => (
            <li key={emoji} className="chip reactchip">
              <span className="reactchip__glyph">{emoji}</span>
              <span className="reactchip__n">{reactions[emoji].count}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
