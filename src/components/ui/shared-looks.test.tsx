import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Deck } from "./deck";
import { DialogActions, DialogPanel } from "./dialog";
import { EmptyState } from "./empty-state";
import { FactText } from "./fact-text";
import { MetricCard } from "./metric-card";
import { Note } from "./note";
import { PageHead, PageSub, TitleMark } from "./page-head";
import { RowList } from "./row-list";
import { SummaryLine } from "./summary-line";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("shared looks draw the same markup the pages typed", () => {
  it("Note, FactText and RowList keep their element and add layout classes", () => {
    expect(html(<Note>Small print</Note>)).toBe('<p class="spec-note">Small print</p>');
    expect(html(<Note as="span" className="mt-2">x</Note>)).toBe('<span class="spec-note mt-2">x</span>');
    expect(html(<FactText>Off a <b>Golf R</b></FactText>)).toBe('<span class="kv">Off a <b>Golf R</b></span>');
    expect(html(<FactText as="p" size="giant" data-testid="asking-price">$1</FactText>)).toBe(
      '<p data-testid="asking-price" class="num-giant">$1</p>',
    );
    expect(html(<RowList as="ol" className="mt-2"><li>a</li></RowList>)).toBe('<ol class="rowlist mt-2"><li>a</li></ol>');
  });

  it("Deck names its layouts by purpose", () => {
    expect(html(<Deck>x</Deck>)).toBe('<div class="deck">x</div>');
    expect(html(<Deck as="section" layout="split">x</Deck>)).toBe('<section class="deck deck--two">x</section>');
    expect(html(<Deck layout="figures">x</Deck>)).toBe('<div class="deck deck--kpi">x</div>');
    expect(html(<Deck layout="figures-five" aria-label="Week">x</Deck>)).toBe(
      '<div aria-label="Week" class="deck deck--kpi deck--kpi-5">x</div>',
    );
    expect(html(<Deck as="form" className="!pb-0" method="post">x</Deck>)).toBe('<form class="deck !pb-0" method="post">x</form>');
  });

  it("a summary line puts the label left and the amount right, the total over a rule", () => {
    expect(html(<SummaryLine label="Parts" value="$10.00" />)).toBe(
      '<div class="sheet__row"><span>Parts</span><b>$10.00</b></div>',
    );
    expect(html(<SummaryLine total label="You pay" value="$12.00" className="items-baseline" />)).toBe(
      '<div class="sheet__row sheet__total items-baseline"><span>You pay</span><b>$12.00</b></div>',
    );
  });

  it("the dialog panel and its button row", () => {
    expect(html(<DialogPanel>x</DialogPanel>)).toBe('<div class="sheet">x</div>');
    expect(html(<DialogPanel className="w-[560px]">x</DialogPanel>)).toBe('<div class="sheet w-[560px]">x</div>');
    expect(html(<DialogActions>x</DialogActions>)).toBe('<div class="sheet__actions">x</div>');
  });

  it("PageHead draws the mark, the task head and a kept sub line", () => {
    const head = html(<PageHead task title="List a" mark="part." sub="Link it to a car." keepSub />);
    expect(head).toBe(
      '<header class="pagehead pagehead--task"><h1>List a <span class="live-word">part.</span></h1><p class="sub sub--keep">Link it to a car.</p></header>',
    );
    expect(html(<PageHead title="Orders" sub="Search." />)).toBe('<header class="pagehead"><h1>Orders</h1><p class="sub">Search.</p></header>');
    expect(html(<PageSub keep className="flex">x</PageSub>)).toBe('<p class="sub sub--keep flex">x</p>');
    expect(html(<TitleMark>key.</TitleMark>)).toBe('<span class="live-word">key.</span>');
  });

  it("EmptyState hero and MetricCard as a door", () => {
    expect(html(<EmptyState hero mark={null} title="Nothing" />)).toBe('<div class="undrawn undrawn--hero"><h3>Nothing</h3></div>');
    const card = html(<MetricCard href="/admin/cases" label="Cases" value={0} blank valueTitle="none" />);
    expect(card).toContain('href="/admin/cases"');
    expect(card).toContain('<p class="num-giant mt-1 num-giant--blank" title="none">0</p>');
    expect(card).toContain('<span class="tile__go" aria-hidden="true">→</span>');
    expect(html(<MetricCard label="Cases" value={2} />)).not.toContain("tile__go");
  });
});
