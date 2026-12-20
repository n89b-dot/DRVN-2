import Link from "next/link";

import { Block, PageHead, PageSub, Statement } from "@/components/ui";
import { REFERENCE_DOCS, SITE_PAGES } from "@/lib/docs/site";

import { Rule } from "../_components/docs-page";

export const metadata = { title: "Docs - DRVN" };

/**
 * Each sheet with where it stands against DESIGN.md (Tuner), in plain grey
 * words: a sheet's state is not an order's, so it takes no dot.
 */
const SHEETS = [
  { href: "/docs/components", title: "Components", note: "Every component, drawn by the real code.", state: "Current" },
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
            <p className="mt-2 text-ink-3">{sheet.note}</p>
            <p className="mt-4 text-small font-semibold text-ink-3">{sheet.state}</p>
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
            <p className="text-label leading-relaxed text-ink-3">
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
