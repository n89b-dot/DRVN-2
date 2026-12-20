import { ButtonLink, PageFrame, PageProblem } from "@/components/ui";

export const metadata = { title: "Not found - DRVN" };

/** A member's 404: an order, offer or message that isn't there or isn't
 *  theirs, and the agent while it is off. It says so without accusing, and
 *  the one way on is their orders (Tuner 7.3f). */
export default function ProductNotFound() {
  return (
    <PageFrame className="pb-16">
      <PageProblem
        eyebrow="404"
        statement={
          <>
            <strong>Not here,</strong> or not yours.
          </>
        }
        action={
          <ButtonLink variant="live" href="/orders">
            Your orders
          </ButtonLink>
        }
      >
        This page doesn&apos;t exist, or it belongs to someone else. Orders, offers and messages are only seen by the people on them.
      </PageProblem>
    </PageFrame>
  );
}
