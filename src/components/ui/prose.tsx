import { Children, cloneElement, Fragment, isValidElement, type ReactElement, type ReactNode } from "react";

import { cx } from "@/lib/format";

import { ProseContents, type ContentsItem } from "./prose-contents";

type HeadingProps = { id?: string; children?: ReactNode };

/** A heading's words, as a reader sees them. */
function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

/** An address for a heading with none: its words without the section number ("1. What DRVN is" → what-drvn-is). */
export function sectionId(label: string): string {
  return label
    .toLowerCase()
    .replace(/^\s*\d+\.\s*/, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * The page's own h2s, in order, each given an address if it has none. Walks
 * the children and any fragments among them; a heading inside another
 * component is that component's, not a section of the text.
 */
function withSections(children: ReactNode, found: ContentsItem[]): ReactNode {
  return Children.map(children, (child) => {
    if (!isValidElement(child)) return child;
    if (child.type === Fragment) {
      const inner = (child as ReactElement<{ children?: ReactNode }>).props.children;
      return <Fragment key={child.key}>{withSections(inner, found)}</Fragment>;
    }
    if (child.type !== "h2") return child;
    const heading = child as ReactElement<HeadingProps>;
    const label = textOf(heading.props.children).trim();
    const id = heading.props.id ?? sectionId(label);
    found.push({ id, label });
    return heading.props.id ? heading : cloneElement(heading, { id });
  });
}

/**
 * Long text to read: the policies. Inter Tight at reading size in a 720px
 * column, real bullets, headings with room above them. Only the text's own
 * paragraphs, lists and h2s take its type, so a notice, a row or a form set
 * inside it keeps its own.
 *
 * `contents` builds a contents list from the text's h2s (an h2 with no `id`
 * is given one from its words): beside the text on a wide screen, held in
 * view, with the section being read as a black pill; folded at the top on a
 * phone, saying how many sections there are. `foot` sits under the text, in
 * its column.
 */
export function Prose({
  contents = false,
  foot,
  className,
  children,
}: {
  contents?: boolean;
  foot?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const sections: ContentsItem[] = [];
  const body = contents ? withSections(children, sections) : children;
  return (
    <div className={cx("prose", contents && sections.length > 0 && "prose--contents", className)}>
      {contents && sections.length > 0 && <ProseContents items={sections} />}
      <div className="prose__text">
        {body}
        {foot != null && foot !== false && <div className="prose__foot">{foot}</div>}
      </div>
    </div>
  );
}
