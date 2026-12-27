import { Avatar, ObjectRow, RowMeta, RowTitle } from "@/components/ui";

/**
 * Compact identity rows — a list of people, wherever people are listed.
 *
 * Promoted out of the Explore route because Home's rail needs the same rows
 * for "Builders to follow" (H-4) and Explore's breaker needs them again
 * (E-4), and a route may not import another route's components. The shape is
 * unchanged: a face (Avatar: the photo, or the first letter of the name
 * without one), name, and one line that says who they are.
 *
 * A row with no button is one link to the member. A row with a button is not
 * a link: its name is, so a tap on Follow follows and goes nowhere. (As one
 * link, the button sat inside it and every tap on it also opened the member.)
 */

export type AccountRowAccount = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  headline?: string | null;
  profile_type?: string | null;
  /** Optional trailing line for context a list can add ("3 cars · 8 updates"). */
  meta?: string | null;
};

export function AccountRowList({
  accounts,
  action,
}: {
  accounts: AccountRowAccount[];
  /** Trailing control per row — a Follow button on a suggestion list. */
  action?: (account: AccountRowAccount) => React.ReactNode;
}) {
  return (
    <div className="rowlist">
      {accounts.map((account) => {
        const name = account.display_name ?? (account.username ? `@${account.username}` : "Account");
        // The handle is one unbreakable word: it ends in an ellipsis before
        // the row's button rather than running under it. The rest of the
        // line wraps as words do.
        const handle = account.display_name && account.username ? `@${account.username}` : null;
        const rest = [account.profile_type === "shop" ? "Shop" : null, account.headline].filter(Boolean).join(" · ");
        const meta =
          account.meta ??
          (handle ? (
            <>
              <span className="trunc inline-block max-w-full align-bottom">{handle}</span>
              {rest ? ` · ${rest}` : null}
            </>
          ) : (
            rest || null
          ));
        const profile = account.username ? `/u/${account.username}` : undefined;
        const face = <Avatar size="md" src={account.avatar_url} name={name} />;
        const button = action?.(account);
        if (button && profile) {
          return (
            <ObjectRow key={account.id} as="div" leading={face} actions={button}>
              <div className="min-w-0">
                <RowTitle href={profile} className="block">
                  {name}
                </RowTitle>
                {meta ? <RowMeta>{meta}</RowMeta> : null}
              </div>
            </ObjectRow>
          );
        }
        return (
          <ObjectRow
            key={account.id}
            as="div"
            href={profile}
            leading={face}
            title={name}
            meta={meta || undefined}
            actions={button}
          />
        );
      })}
    </div>
  );
}
