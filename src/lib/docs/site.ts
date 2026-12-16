/**
 * Registry for the DRVN docs microsite (/docs).
 *
 * Every HTML page under /docs but the landing page has a markdown twin so agents and LLMs can read
 * the same documentation as plain text: the twin is served at /docs/md/<slug>
 * with a text/markdown content type, and /docs/llms.txt indexes all of them.
 *
 * `file` paths are relative to the repository root. Authored microsite pages
 * live in docs/site/; reference entries point at pre-existing repo documents
 * (the Livesheet design.md contract, the component design doc, the PRD…) so
 * the microsite is one front door to everything.
 */

export type DocEntry = {
  slug: string;
  title: string;
  description: string;
  /** Repo-root-relative path to the markdown source. */
  file: string;
  /** Authored microsite page (has an HTML twin at /docs/<slug>) vs raw reference doc. */
  kind: "site" | "reference";
};

export const SITE_PAGES: DocEntry[] = [
  {
    slug: "brand",
    title: "Brand",
    description: "The DRVN name, wordmark, voice, palette and photography rules.",
    file: "docs/site/brand.md",
    kind: "site",
  },
  {
    slug: "design-system",
    title: "Design system — Livesheet",
    description:
      "How Livesheet functions: concept, tokens, day/night theming, geometry, motion.",
    file: "docs/site/design-system.md",
    kind: "site",
  },
  {
    slug: "typography",
    title: "Typography",
    description: "IBM Plex Sans + Mono, the full type scale, and usage rules.",
    file: "docs/site/typography.md",
    kind: "site",
  },
  {
    slug: "components",
    title: "Components",
    description: "The complete component catalog, categorized, with markup shapes.",
    file: "docs/site/components.md",
    kind: "site",
  },
  {
    slug: "motion",
    title: "Motion",
    description:
      "The DRVN motion language: philosophy, Motion for React vs CSS boundary, timing, springs, recipes, reduced motion.",
    file: "docs/site/motion.md",
    kind: "site",
  },
  {
    slug: "patterns",
    title: "Patterns",
    description:
      "Page-level patterns: route map, commerce flows, empty states, form states.",
    file: "docs/site/patterns.md",
    kind: "site",
  },
  {
    slug: "rules",
    title: "Rules",
    description:
      "The do/don't contract: design rules, content rules, accessibility, engineering conventions.",
    file: "docs/site/rules.md",
    kind: "site",
  },
  {
    slug: "material",
    title: "Material 3 as a behavioral reference",
    description:
      "What the component library borrows from Material 3 (behavior, adaptive model) and what it never will (any of Google's styling).",
    file: "docs/site/material.md",
    kind: "site",
  },
];

export const REFERENCE_DOCS: DocEntry[] = [
  {
    slug: "search",
    title: "DRVN search",
    description:
      "Marketplace search and the search field: lanes, cars and members, providers, indexing lifecycle, hydration and privacy model.",
    file: "docs/site/search.md",
    kind: "reference",
  },
  {
    slug: "vehicles",
    title: "Vehicle identity & fitment",
    description:
      "The DRVN-owned catalog, data sources and licenses (vPIC, VehiclesDB CC-BY), the Add Car flows, and lightweight fitment.",
    file: "docs/site/vehicles.md",
    kind: "reference",
  },
  {
    slug: "notifications",
    title: "Notifications",
    description:
      "Every notification kind, its governing preference and source (generated table), the delivery seam, and alert etiquette.",
    file: "docs/site/notifications.md",
    kind: "reference",
  },
  {
    slug: "operations",
    title: "Operations — jobs, admin, selling IA",
    description:
      "Background-job architecture and decisions, transaction diagnostics, admin cases/authorization, the Selling IA, analytics.",
    file: "docs/site/operations.md",
    kind: "reference",
  },
  {
    slug: "livesheet-design-md",
    title: "Livesheet design.md (source contract)",
    description:
      "The machine-readable Livesheet design contract: every token, component spec and motion rule.",
    file: "design-mockups/livesheet/design.md",
    kind: "reference",
  },
  {
    slug: "product-overview",
    title: "Product overview",
    description: "What DRVN is and how the product fits together.",
    file: "docs/product-overview.md",
    kind: "reference",
  },
  {
    slug: "prd",
    title: "PRD",
    description: "The product definition: what DRVN is, what each page holds and how it behaves. Kept current in place.",
    file: "docs/PRD.md",
    kind: "reference",
  },
  {
    slug: "design-md",
    title: "DESIGN.md, the design system",
    description: "Tuner: type, colour, shape, movement, the signature pieces, and the rule about using components.",
    file: "DESIGN.md",
    kind: "reference",
  },
  {
    slug: "decision-tuner",
    title: "Decision: Tuner is the design system (15 Dec 2026)",
    description: "Neil's rulings on the move to Tuner, and what they end.",
    file: "docs/decisions/tuner-design-system.md",
    kind: "reference",
  },
  {
    slug: "prd-2026-12",
    title: "PRD, December 2026 (historical)",
    description: "SUPERSEDED by the PRD. The marketplace-first direction as it was first written.",
    file: "docs/DRVN-PRD-2026-12.md",
    kind: "reference",
  },
  {
    slug: "decision-marketplace-first",
    title: "Decision — marketplace first (8 Dec 2026)",
    description: "The dated record of the direction change and Neil's rulings, for the Intelligence OS and for anyone asking why.",
    file: "docs/decisions/marketplace-first.md",
    kind: "reference",
  },
  {
    slug: "prd-2026-09",
    title: "PRD — September 2026 direction (historical)",
    description: "SUPERSEDED by the December 2026 PRD — retained as history. Two front doors, Explore, the feed and posting.",
    file: "docs/DRVN-PRD-2026-09.md",
    kind: "reference",
  },
  {
    slug: "production-runbook",
    title: "Production runbook",
    description: "Operating the deployed product: jobs, webhooks, incident notes.",
    file: "docs/production-runbook.md",
    kind: "reference",
  },
  {
    slug: "listing-importer-spec",
    title: "Listing importer specification",
    description:
      "The Existing Listing Importer as built: sources, policies, pipeline, non-invention rules, review UX.",
    file: "docs/listing-importer-spec.md",
    kind: "reference",
  },
  {
    slug: "listing-import",
    title: "Listing import system",
    description:
      "Operating the importer (0047): state machine, safe fetch, adapters, AI contract, media lifecycle, analytics, troubleshooting.",
    file: "docs/site/listing-import.md",
    kind: "reference",
  },
];

export const ALL_DOCS: DocEntry[] = [...SITE_PAGES, ...REFERENCE_DOCS];

export function findDoc(slug: string): DocEntry | undefined {
  return ALL_DOCS.find((doc) => doc.slug === slug);
}
