import { Lead } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/Lead", component: Lead } satisfies ExampleMeta;

export const FirstSentence: Example = {
  name: "The owner's words about a car: the first sentence black, the rest grey",
  render: () => (
    <Lead firstSentence>
      {"The modern counterpoint to the 2003 M3. Daily driven, tracked twice a year, and everything that came off it is listed with the miles it did."}
    </Lead>
  ),
};

export const Picked: Example = {
  name: "Words picked out in black by hand",
  render: () => (
    <Lead>
      <strong>Track days most months.</strong> What comes off the cars is sold when it is replaced.
    </Lead>
  ),
};

export const LineBreaks: Example = {
  name: "Line breaks the member typed are kept",
  render: () => (
    <Lead firstSentence>{"Bought it in 2019 with 40k on it.\nEngine out in 2023 for a full refresh."}</Lead>
  ),
};
