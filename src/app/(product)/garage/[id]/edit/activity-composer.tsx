/**
 * Build-updates section of the car editor, read-only: posting is off
 * (December 2026), so this lists what was posted and offers nothing that
 * writes or edits one. It goes when the car pages stop reading posts.
 */
export function ActivityComposer({
  posts,
}: {
  posts: { id: string; title: string; published_at: string | null }[];
}) {
  if (posts.length === 0) return null;
  return (
    <section className="tile">
      <div className="tile__head">
        <span className="microlabel microlabel--ink">Build updates</span>
      </div>
      <ul className="feed mt-2">
        {posts.map((post) => (
          <li key={post.id}>
            <span className="min-w-0 flex-1 truncate">{post.title}</span>
            <span className="amt">
              {post.published_at ? new Date(post.published_at).toLocaleDateString() : "Draft"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
