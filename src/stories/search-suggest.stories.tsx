import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { SuggestingSearchField, type SearchSuggestGroup } from "@/components/ui";

const GROUPS: SearchSuggestGroup[] = [
  {
    kind: "parts",
    label: "Parts",
    items: [
      { id: "p1", label: "APR carbon intake — MK8 Golf R", sub: "$385.00", href: "#apr" },
    ],
  },
  {
    kind: "sellers",
    label: "Sellers",
    items: [{ id: "s1", label: "Kaito Ishikawa", sub: "4 parts for sale", href: "#kaito" }],
  },
  {
    kind: "cars",
    label: "Cars",
    items: [
      { id: "c1", label: "2024 Volkswagen Golf R", sub: null, href: "#golf-r" },
      { id: "c2", label: "1999 Nissan Silvia", sub: null, href: "#silvia" },
    ],
  },
];

/** Static fetcher so the story works without the app's suggest endpoint —
 *  type two or more characters to open the grouped popover. */
async function storyFetcher(q: string): Promise<SearchSuggestGroup[]> {
  const needle = q.toLowerCase();
  return GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        item.label.toLowerCase().includes(needle) || item.sub?.toLowerCase().includes(needle)
    ),
  })).filter((group) => group.items.length > 0);
}

function Demo() {
  return (
    <form role="search" className="finder" onSubmit={(event) => event.preventDefault()}>
      <div className="finder__main">
        <SuggestingSearchField
          label="Search parts"
          placeholder="Try “golf”, “kaito” or “apr”…"
          endpoint="/unused-in-story"
          fetcher={storyFetcher}
        />
      </div>
    </form>
  );
}

const meta = {
  title: "Forms/SuggestingSearchField",
  component: Demo,
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
