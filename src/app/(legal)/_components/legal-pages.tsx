import { FilterGroup, FilterLink } from "@/components/ui";

const PAGES = [
  { key: "terms", label: "Terms", href: "/terms" },
  { key: "privacy", label: "Privacy", href: "/privacy" },
  { key: "fees", label: "Fees", href: "/fees" },
  { key: "protection", label: "Protection", href: "/protection" },
  { key: "copyright", label: "Copyright", href: "/copyright" },
] as const;

export type LegalPage = (typeof PAGES)[number]["key"];

/** The five policy pages as pills under the text, the one being read black. */
export function LegalPages({ current }: { current: LegalPage }) {
  return (
    <FilterGroup as="nav" ariaLabel="Policies">
      {PAGES.map((page) => (
        <FilterLink key={page.key} href={page.href} selected={page.key === current} aria-current={page.key === current ? "page" : undefined}>
          {page.label}
        </FilterLink>
      ))}
    </FilterGroup>
  );
}
