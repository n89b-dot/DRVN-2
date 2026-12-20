import { ShareButton } from "@/components/ui";

import { MEMBERS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

/**
 * Pressing it opens this device's share sheet, or copies the link and says
 * "Link copied" where there is none. Nothing is sent anywhere.
 */
export default { title: "Actions/ShareButton", component: ShareButton } satisfies ExampleMeta;

export const Default: Example = {
  name: "Ghost, on a member's page",
  render: () => <ShareButton url={`/u/${MEMBERS.kaito.username}`} title={MEMBERS.kaito.name} />,
};

export const OwnWords: Example = {
  name: "Its own words, as the ink button",
  render: () => (
    <ShareButton
      url="/listings/listing-exhaust"
      title="Akrapovič Slip-On Line titanium exhaust"
      variant="default"
      label="Share this part"
    />
  ),
};

export const Small: Example = {
  name: "Small, in a row of small pills (your own profile's head)",
  render: () => <ShareButton url="/u/apexmarisol" title="Marisol Vega" variant="default" size="s" />,
};
