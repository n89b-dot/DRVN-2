import { redirect } from "next/navigation";

import { Breadcrumb, EmptyState, Foot, FormPage, PageSub, Statement, TextLink } from "@/components/ui";
import { resolveImportConfig } from "@/lib/listing-import/config";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { ImportFlow } from "./import-flow";
import { opensPaste, prefillUrl, refusedUrl } from "./prefill";

export const metadata = { title: "Import a listing - DRVN" };

/**
 * The time a server action called from this page may run. Each import step
 * (fetch the page, ask the model, copy photos) is bounded well under this;
 * without a stated limit the host's default applies, which is ten seconds on
 * some plans and would cut a slow source or model answer off mid-step.
 */
export const maxDuration = 60;

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ resume?: string; url?: string | string[]; paste?: string | string[] }>;
}) {
  const { resume, url, paste } = await searchParams;

  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const [{ data: profile }, config] = await Promise.all([
    supabase.from("profiles").select("import_attested_at").eq("id", user.id).maybeSingle(),
    Promise.resolve(resolveImportConfig()),
  ]);

  return (
    <FormPage width="narrow">
      <header className="mb-6 grid gap-3 pt-4 md:mb-8">
        <Breadcrumb back crumbs={[{ href: "/sell", label: "List a part" }]} />
        <Statement size="m">
          Bring <strong>a listing</strong> with you.
        </Statement>
        <PageSub keep>
          Paste the link to a listing you have put up somewhere else. DRVN reads that one page and builds a
          draft for you to review.
        </PageSub>
      </header>

      {config.aiMode === "disabled" ? (
        <EmptyState
          title="Importing is temporarily unavailable"
          action={
            <TextLink href="/sell">
              Create the listing yourself →
            </TextLink>
          }
        >
          The organizer behind imports is offline right now — your listing is safe where it is.
        </EmptyState>
      ) : (
        <ImportFlow
          attested={Boolean(profile?.import_attested_at)}
          resumeImportId={resume ?? null}
          initialUrl={prefillUrl(url)}
          urlRefused={refusedUrl(url)}
          startInPaste={opensPaste(paste)}
        />
      )}

      {/* The 48 hours is said once, under the form; List a part is the
          crumb above. */}
      <Foot left="DRVN — Import a listing" />
    </FormPage>
  );
}
