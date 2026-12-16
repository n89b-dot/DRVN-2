import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * A quiet action written as words: "View all", "Edit", "Open label". Every
 * text link on a page is this component, so the link voice changes in one
 * place. It is not a call to action; that is `Button` / `ButtonLink`.
 *
 * `tone` says where the link sits, not how it looks:
 * - `default` — a link of its own: "View all", a section's "Edit".
 * - `quiet`   — a minor action beside a row's content: "Replace", "Unlink".
 * - `inline`  — a link inside a sentence. It keeps the sentence's own type.
 * - `fine`    — small and grey, under everything else: "Report this listing".
 *
 * `press` gives a link of its own the 40px press area of the touch floor
 * without changing how it looks: the box grows to 40px tall and its line
 * keeps its height. A link inside a sentence doesn't take it.
 *
 * What it renders follows from the props:
 * - `href` — a page in DRVN, through Next's `Link` (prefetch, client
 *   navigation, `#section` jumps on the same page).
 * - `href` + `external` — another site. Opens in a new tab with
 *   `rel="noreferrer"`; add `nofollow` for links a member typed in.
 * - no `href` — a `<button>` that reads as a link: it does something on this
 *   page (retry, add, show the form). `type` defaults to `button`; pass
 *   `submit` inside a form.
 */
export type TextLinkTone = "default" | "quiet" | "inline" | "fine";

type Own = {
  tone?: TextLinkTone;
  /** The chosen one in a row of links (a filter, a sort): marked for
   *  assistive tech with `aria-current` and drawn as chosen. */
  current?: boolean;
  /** A 40px press area, drawn the same: for a link that stands on its own
   *  beside a button ("Manage →" next to List a part). */
  press?: boolean;
  /** Layout only: margins, alignment, flex behaviour. */
  className?: string;
  children: ReactNode;
};

type InternalProps = Own & { external?: false; nofollow?: never } & Omit<
    ComponentPropsWithoutRef<typeof Link>,
    "className" | "children"
  >;

type ExternalProps = Own & {
  href: string;
  external: true;
  /** For an address a member typed: search engines should not follow it. */
  nofollow?: boolean;
} & Omit<ComponentPropsWithoutRef<"a">, "className" | "children" | "href" | "target" | "rel">;

type ActionProps = Own & { href?: never; external?: never; nofollow?: never } & Omit<
    ComponentPropsWithoutRef<"button">,
    "className" | "children"
  >;

export type TextLinkProps = InternalProps | ExternalProps | ActionProps;

const LINK_CLASS = "jumplink";

const TONE_CLASS: Record<TextLinkTone, string> = {
  default: LINK_CLASS,
  quiet: "jumplink jumplink--quiet disabled:opacity-50",
  inline: "underline",
  fine: "jumplink jumplink--quiet jumplink--fine",
};

// The chosen one: its line is drawn in the ink, and a little heavier.
const CURRENT_CLASS = "!text-ink !decoration-ink decoration-2";

function linkClass(tone: TextLinkTone, current: boolean | undefined, press: boolean | undefined, className?: string) {
  return cx(TONE_CLASS[tone], current && CURRENT_CLASS, press && "jumplink--press", className);
}

export function TextLink(props: TextLinkProps) {
  const ariaCurrent = props.current ? ("true" as const) : undefined;
  if (props.href === undefined) {
    const {
      className,
      children,
      tone = "default",
      current,
      press,
      type = "button",
      ...rest
    } = props as ActionProps;
    return (
      <button
        type={type}
        aria-current={ariaCurrent}
        className={linkClass(tone, current, press, className)}
        {...rest}
      >
        {children}
      </button>
    );
  }
  if (props.external) {
    const {
      className,
      children,
      tone = "default",
      current,
      press,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- our prop, not the anchor's
      external,
      nofollow,
      ...rest
    } = props;
    return (
      <a
        target="_blank"
        rel={nofollow ? "nofollow noreferrer" : "noreferrer"}
        aria-current={ariaCurrent}
        className={linkClass(tone, current, press, className)}
        {...rest}
      >
        {children}
      </a>
    );
  }
  const {
    className,
    children,
    tone = "default",
    current,
    press,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- our props, not the Link's
    external,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- our props, not the Link's
    nofollow,
    ...rest
  } = props as InternalProps;
  return (
    <Link aria-current={ariaCurrent} className={linkClass(tone, current, press, className)} {...rest}>
      {children}
    </Link>
  );
}

/**
 * The words on a card that is itself one link ("View build →"). It reads as a
 * text link but is not one, so the card keeps a single link inside it.
 */
export function LinkCue({ children }: { children: ReactNode }) {
  return <span className={LINK_CLASS}>{children}</span>;
}

/**
 * Text that opens more below it: "Shipping it yourself instead?", "payload".
 * A native `<details>` whose summary reads as a text link, so it works with
 * no script and with the keyboard.
 */
export function Disclosure({
  summary,
  className,
  children,
  ...rest
}: {
  /** The words that open it. */
  summary: ReactNode;
  /** Layout only, on the `<details>`. */
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"details">, "className" | "children">) {
  return (
    <details className={className} {...rest}>
      <summary className={cx(LINK_CLASS, "cursor-pointer")}>{summary}</summary>
      {children}
    </details>
  );
}
