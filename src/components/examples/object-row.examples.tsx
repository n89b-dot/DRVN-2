import { Avatar, Badge, Block, Button, ObjectRow, RowList } from "@/components/ui";

import { LISTINGS, PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/ObjectRow", component: ObjectRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "A listing row with a photo, and a long title with no photo",
  render: () => (
    <div className="grid max-w-[640px]">
      <ObjectRow
        href={`/listings/${LISTINGS.exhaust.id}`}
        media={{ src: PHOTO.exhaust, alt: LISTINGS.exhaust.title }}
        title={LISTINGS.exhaust.title}
        meta="$1,895.00 · Off a 2019 Volkswagen Golf R"
        actions={<Badge tone="live">Live</Badge>}
      />
      <ObjectRow
        media={{ src: undefined, alt: LISTINGS.intake.title }}
        title={LISTINGS.intake.title}
        meta="$720.00 · Newark, NJ"
        actions={
          <Button variant="quiet" onClick={() => {}}>
            Remove
          </Button>
        }
      />
    </div>
  ),
};

export const States: Example = {
  name: "Done and gone",
  render: () => (
    <div className="grid max-w-[640px]">
      <ObjectRow
        state="done"
        media={{ src: PHOTO.wheels, alt: LISTINGS.wheels.title }}
        title={LISTINGS.wheels.title}
        meta="Delivered 14 Dec"
        actions={<Badge tone="ok">Delivered</Badge>}
      />
      <ObjectRow
        state="gone"
        media={{ src: PHOTO.golfRInterior, alt: LISTINGS.seats.title }}
        title={LISTINGS.seats.title}
        meta="$950.00 · Sold to another buyer"
        actions={<Badge tone="spent">Sold</Badge>}
      />
    </div>
  ),
};

export const WithAvatar: Example = {
  name: "A member's initial leading the row",
  render: () => (
    <div className="grid max-w-[640px]">
      <ObjectRow
        leading={<Avatar size="sm" name="Kai Nakamura" />}
        title="Kaito Nakamura"
        meta="Are the clamps and gaskets included?"
        actions={<Badge tone="live">New</Badge>}
      />
    </div>
  ),
};

export const ActionsUnder: Example = {
  name: "A trailing state that drops under the text on a phone",
  render: () => (
    <div className="grid max-w-[640px]">
      <ObjectRow
        href={`/listings/${LISTINGS.exhaust.id}`}
        media={{ src: PHOTO.exhaust, alt: LISTINGS.exhaust.title }}
        title={LISTINGS.exhaust.title}
        meta="$1,650.00 offered · $1,895.00 asking"
        actions={<Badge tone="warn">Waiting on you</Badge>}
        actionsUnder
      />
    </div>
  ),
};

export const Below: Example = {
  name: "A row's buttons on their own line, More at the right (My listings)",
  render: () => (
    <div className="grid max-w-[640px]">
      <RowList>
        <ObjectRow
          media={{ src: PHOTO.exhaust, alt: LISTINGS.exhaust.title }}
          mediaHref={`/listings/${LISTINGS.exhaust.id}`}
          title={LISTINGS.exhaust.title}
          meta="Top offer $1,650 from Lena Park · ends in 21 hours · 214 views"
          below={[
            <Button key="offer">See the offer</Button>,
            <Button key="edit">Edit</Button>,
          ]}
          more={
            <Button variant="quiet" aria-label="More for this listing">
              ···
            </Button>
          }
        />
      </RowList>
    </div>
  ),
};

export const Quiet: Example = {
  name: "One row on a white block, on grey",
  render: () => (
    <Block className="grid max-w-[640px]">
      <ObjectRow
        quiet
        href={`/listings/${LISTINGS.exhaust.id}`}
        media={{ src: PHOTO.exhaust, alt: LISTINGS.exhaust.title }}
        title={LISTINGS.exhaust.title}
        meta="Asking $1,895 · $45 shipping · From a 2018 BMW M3"
      />
    </Block>
  ),
};

export const AsButtons: Example = {
  name: "Rows as buttons: the whole row chooses one (Import, several parts in one post)",
  render: () => (
    <div className="grid max-w-[640px]">
      <RowList>
        <ObjectRow title="APR intake, carbon" meta="$250" onClick={() => undefined} />
        <ObjectRow title="Stock downpipe with cats, off a 2019 Golf R" meta="$120" onClick={() => undefined} />
        <ObjectRow title="Wheel spacers, 15mm" onClick={() => undefined} />
      </RowList>
    </div>
  ),
};
