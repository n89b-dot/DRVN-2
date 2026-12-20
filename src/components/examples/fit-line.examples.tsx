import { FitLine } from "@/components/commerce";

import { LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/FitLine", component: FitLine } satisfies ExampleMeta;

export const Default: Example = {
  name: "The seller listed your car: black, with a tick",
  render: () => <FitLine fit={{ text: "Fits your 2022 BMW M4 Competition", stated: true }} />,
};

export const NotStated: Example = {
  name: "Same model, not listed by the seller: grey, no claim",
  render: () => <FitLine fit={{ text: "Same model as yours, check it fits", stated: false }} />,
};

export const LongName: Example = {
  name: "A long car name wraps",
  render: () => (
    <div className="max-w-[240px]">
      <FitLine fit={{ text: `Fits your ${LONG_CAR_NAME}`, stated: true }} />
    </div>
  ),
};

export const CarNamed: Example = {
  name: "The page has named the car: Fits, and what it came off",
  render: () => <FitLine fit={{ text: "Fits", stated: true }} more="Off a 2003 BMW M3" />,
};

export const Held: Example = {
  name: "Being read again: its room kept, nothing seen or read out",
  render: () => (
    <div className="max-w-[240px]">
      <FitLine fit={{ text: `Fits your ${LONG_CAR_NAME}`, stated: true }} held />
      <p>The line below a held one stays where it was.</p>
    </div>
  ),
};
