import { PartCard, PartGrid } from "@/components/commerce";
import type { ListingCardData } from "@/components/ui";

import { CARS, LISTINGS, LONG_CAR_NAME, MEMBERS, PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/PartCard", component: PartCard } satisfies ExampleMeta;

const golf = { year: CARS.golfR.year, make: CARS.golfR.make, model: CARS.golfR.model };
const giulia = { year: CARS.giulia.year, make: CARS.giulia.make, model: CARS.giulia.model };

/** A part for each line of the fit table, and the hard cases (DESIGN.md, "Checking a page"). */
const PARTS = {
  fits: {
    ...LISTINGS.wheels,
    id: "pc-fits",
    shipping_mode: "flat",
    shipping_cents: 0,
    seller_id: "seller-marisol",
    source_car_name: "2019 Volkswagen Golf R",
    source_car_slug: CARS.golfR.slug,
    fit: { kind: "seller_stated", car: golf },
    viewer_saved: true,
    viewer_liked: true,
  },
  sameModel: {
    ...LISTINGS.exhaust,
    id: "pc-same",
    price_cents: 12999,
    shipping_mode: "flat",
    shipping_cents: 4500,
    seller_id: "seller-kaito",
    fit: { kind: "source_model", car: golf },
  },
  longest: {
    ...LISTINGS.intake,
    id: "pc-long",
    shipping_mode: "pickup_only",
    seller_id: "seller-tommy",
    source_car_name: LONG_CAR_NAME,
    source_car_slug: CARS.giulia.slug,
    fit: { kind: "seller_stated", car: giulia },
  },
  yearNeeded: {
    ...LISTINGS.exhaust,
    id: "pc-year",
    title: "Brembo GT front brake kit, 6-piston",
    cover_url: PHOTO.golfRWheel,
    seller_id: "seller-kaito",
    fit: { kind: "year_needed", car: { ...golf, year: null } },
  },
  otherYears: {
    ...LISTINGS.exhaust,
    id: "pc-other-years",
    title: "OEM rear diffuser",
    cover_url: PHOTO.golfRRear,
    seller_id: "seller-kaito",
    fit: { kind: "outside_years", car: golf },
  },
  sold: {
    ...LISTINGS.seats,
    id: "pc-sold",
    seller_id: "seller-marisol",
    seller: { name: MEMBERS.marisol.name, username: MEMBERS.marisol.username },
  },
} satisfies Record<string, ListingCardData>;

export const Default: Example = {
  name: "Marketplace: a fit (saved and liked), the same model with a price in cents, a long title and car with no photo and pickup only",
  render: () => (
    <PartGrid label="Parts for sale">
      <PartCard key="a" part={PARTS.fits} isLoggedIn viewerId="me" />
      <PartCard key="b" part={PARTS.sameModel} isLoggedIn viewerId="me" />
      <PartCard key="c" part={PARTS.longest} isLoggedIn viewerId="me" />
    </PartGrid>
  ),
};

export const YearLines: Example = {
  name: "The two year lines, and sold (no cart, said beside the price)",
  render: () => (
    <PartGrid label="Parts for sale">
      <PartCard key="a" part={PARTS.yearNeeded} isLoggedIn viewerId="me" />
      <PartCard key="b" part={PARTS.otherYears} isLoggedIn viewerId="me" />
      <PartCard key="c" part={PARTS.sold} isLoggedIn viewerId="me" />
    </PartGrid>
  ),
};

export const GoneButSaved: Example = {
  name: "Sold and on hold, already saved: only the bookmark to remove the save (no Like, cart or new save)",
  render: () => (
    <PartGrid label="Saved parts">
      <PartCard key="a" part={{ ...PARTS.sold, viewer_saved: true }} isLoggedIn viewerId="me" path="/saved" />
      <PartCard key="b" part={{ ...PARTS.sold, id: "pc-held", status_flag: "reserved", viewer_saved: true }} isLoggedIn viewerId="me" path="/saved" />
    </PartGrid>
  ),
};

export const Own: Example = {
  name: "Your own part: Edit on the photo, no Save, cart or Like",
  render: () => (
    <PartGrid label="Your parts">
      <PartCard key="a" part={PARTS.fits} isLoggedIn viewerId="seller-marisol" />
    </PartGrid>
  ),
};

export const SignedOut: Example = {
  name: "Signed out: the actions ask to sign in",
  render: () => (
    <PartGrid label="Parts for sale">
      <PartCard key="a" part={{ ...PARTS.sameModel, fit: null }} />
    </PartGrid>
  ),
};

export const Home: Example = {
  name: "Home's form: Save on the photo, the price with Like, the title, and why it is there",
  render: () => (
    <PartGrid label="Parts for your cars">
      <PartCard key="a" form="home" part={PARTS.fits} isLoggedIn viewerId="me" />
      <PartCard key="b" form="home" part={{ ...PARTS.sameModel, fit: null, shown_because: `You follow ${MEMBERS.kaito.name}` }} isLoggedIn viewerId="me" />
      <PartCard key="c" form="home" part={PARTS.longest} isLoggedIn viewerId="me" />
    </PartGrid>
  ),
};

export const Square: Example = {
  name: "A square photo, an upright one and a 4:3 one",
  render: () => (
    <PartGrid label="Parts for sale">
      <PartCard key="a" part={{ ...PARTS.sameModel, cover_shape: "square" }} isLoggedIn viewerId="me" />
      {/* An upright photo (3:4) is shown square, not cut to 4:3. */}
      <PartCard key="u" part={{ ...PARTS.yearNeeded, id: "pc-upright", title: "OEM 15-inch alloy wheel with tyre", cover_url: PHOTO.wheelsUpright, cover_shape: "square" }} isLoggedIn viewerId="me" />
      <PartCard key="b" part={{ ...PARTS.yearNeeded, cover_shape: "wide" }} isLoggedIn viewerId="me" />
    </PartGrid>
  ),
};
