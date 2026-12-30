/** The two notes beside the car's card on the Marketplace's front. Fixed
 *  words and photos: to change what they say, change them here. */
export const FRONT_NOTES = [
  {
    photo: "/marketplace/held.jpg",
    label: "Every order is protected",
    title: "The seller is paid after your part arrives",
    link: { words: "How it works", href: "/protection" },
  },
  {
    photo: "/marketplace/sell.jpg",
    label: "Selling",
    title: "Parts on the shelf? Someone is building the same car",
    link: { words: "List a part", href: "/sell" },
  },
] as const;

/** The car's card, while no car is chosen (or the one chosen has no photo). */
export const CAR_CARD_PHOTO = "/marketplace/fit.jpg";
