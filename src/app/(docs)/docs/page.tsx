import Link from "next/link";

import { Block, PageHead, PageSub, Statement } from "@/components/ui";
import { REFERENCE_DOCS, SITE_PAGES } from "@/lib/docs/site";

import { Rule } from "../_components/docs-page";

export const metadata = { title: "Docs - DRVN" };

/**
 * Each sheet with where it stands against DESIGN.md (Tuner), in plain grey
 * words: a sheet's state is not an order's, so it takes no dot. Current
 * first, then partly out of date, then the older look.
 */
const SHEETS = [
  { href: "/docs/components", title: "Components", note: "Every component, drawn by the real code.", state: "Current" },
  { href: "/docs/patterns", title: "Patterns", note: "How pages are put together from the shells.", state: "Partly out of date" },
  { href: "/docs/motion", title: "Motion", note: "When things move, and how far.", state: "Partly out of date" },
  { href: "/docs/brand", title: "Brand", note: "The mark, the voice, the palette.", state: "Describes the older look" },
  { href: "/docs/design-system", title: "Design system", note: "Tokens and how they are used.", state: "Describes the older look" },
  { href: "/docs/typography", title: "Typography", note: "The type scale.", state: "Describes the older look" },
  { href: "/docs/rules", title: "Rules", note: "What the checks refuse.", state: "Describes the older look" },
  { href: "/docs/material", title: "Material", note: "Surfaces and depth.", state: "Describes the older look" },
  { href: "/docs/implementation", title: "Implementation", note: "How the system was built, in order.", state: "Mentions removed pages" },
] as const;

export default function DocsHome() {
  return (
    <>
      <PageHead eyebrow="Docs · staff only">
        <Statement>
          <strong>How DRVN</strong> is drawn.
        </Statement>
        <PageSub>DESIGN.md is the system. Where a sheet here disagrees with it, DESIGN.md wins.</PageSub>
      </PageHead>

      <div className="deck deck--three">
        {SHEETS.map((sheet) => (
          <Block key={sheet.href} href={sheet.href}>
            <h2 className="text-title">{sheet.title}</h2>
            <p className="mt-2 text-dim">{sheet.note}</p>
            <p className="mt-4 text-small font-semibold text-dim">{sheet.state}</p>
          </Block>
        ))}
      </div>

      <section className="mt-10">
        <div className="mb-3 flex items-baseline gap-3">
          <span className="microlabel !mb-0">For LLMs and agents</span>
        </div>
        <Rule className="mb-4" />
        <div className="deck deck--two">
          <div className="tile">
            <div className="tile__head">
              <span className="microlabel !mb-0">Markdown twins</span>
              <span className="kv">/docs/md/&lt;slug&gt;</span>
            </div>
            <p className="text-label leading-relaxed text-dim">
              Every page here has a plain-markdown twin served with{" "}
              <span className="kv">text/markdown</span>. Fetch{" "}
              <Link className="jumplink" href="/docs/llms.txt">
                /docs/llms.txt
              </Link>{" "}
              once for the full index, then read any document as raw text — no HTML parsing
              needed.
            </p>
          </div>
          <div className="tile">
            <div className="tile__head">
              <span className="microlabel !mb-0">Reference library</span>
              <span className="kv">raw markdown</span>
            </div>
            <div className="rowlist">
              {REFERENCE_DOCS.map((doc) => (
                <div key={doc.slug} className="flex items-baseline justify-between gap-3 border-t border-rule-soft py-2 first:border-t-0 first:pt-0">
                  <Link className="jumplink" href={`/docs/md/${doc.slug}`}>
                    {doc.title}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-3 flex items-baseline gap-3">
          <span className="microlabel !mb-0">Index</span>
          <span className="microlabel !mb-0">{SITE_PAGES.length + REFERENCE_DOCS.length} documents</span>
        </div>
        <Rule className="mb-4" />
        <div className="tile">
          <table className="spec w-full">
            <tbody>
              {SITE_PAGES.map((page) => (
                <tr key={page.slug}>
                  <td>
                    <Link className="jumplink" href={`/docs/${page.slug}`}>
                      {page.title}
                    </Link>
                  </td>
                  <td>
                    <Link className="jumplink" href={`/docs/md/${page.slug}`}>
                      md ↗
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
