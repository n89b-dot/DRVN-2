"use client";

import { Button, SidePanel, SidePanelProvider, useSidePanel } from "@/components/ui";

import { CARS, LONG_CAR_NAME } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/SidePanelProvider", component: SidePanelProvider } satisfies ExampleMeta;

/**
 * The provider holds which panel is open, by key: opening one closes the
 * other. The app frame renders it; this example renders its own because the
 * docs page has no frame. Panels show from 1081px only. Opening one sets the
 * `ls-panel` cookie, as in the app; Close clears it.
 */
function Openers() {
  const panel = useSidePanel();
  return (
    <div className="grid justify-items-start gap-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => panel.open("docs-example-golf")}>
          Open the Golf R panel
        </Button>
        <Button variant="ghost" onClick={() => panel.open("docs-example-giulia")}>
          Open the Giulia panel
        </Button>
      </div>
      <p>Open: {panel.openKey ?? "none"}</p>
    </div>
  );
}

export const Default: Example = {
  name: "Two panels, one open at a time",
  render: () => (
    <SidePanelProvider>
      <Openers />
      <SidePanel panelKey="docs-example-golf" label="2019 Volkswagen Golf R" title={`${CARS.golfR.year} ${CARS.golfR.make} ${CARS.golfR.model}`}>
        <p className="py-4">Parts listed off this car, and what fits it.</p>
      </SidePanel>
      <SidePanel panelKey="docs-example-giulia" label={LONG_CAR_NAME} title={LONG_CAR_NAME}>
        <p className="py-4">No photo of this car yet. Parts listed off it show here.</p>
      </SidePanel>
    </SidePanelProvider>
  ),
};
