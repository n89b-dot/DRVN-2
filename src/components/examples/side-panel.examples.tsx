"use client";

import { Button, DataRow, SidePanel, SidePanelProvider, useSidePanel } from "@/components/ui";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/SidePanel", component: SidePanel } satisfies ExampleMeta;

/**
 * The docs page has no app frame, so the example brings its own
 * SidePanelProvider. The panel shows beside the page from 1081px only; below
 * that the app sends people to the full page instead, and the button here
 * does nothing. Opening it sets the `ls-panel` cookie, as in the app; Close
 * clears it.
 */
function Opener({ panelKey, label }: { panelKey: string; label: string }) {
  const panel = useSidePanel();
  return (
    <Button variant="ghost" onClick={() => panel.toggle(panelKey)}>
      {label}
    </Button>
  );
}

export const Default: Example = {
  name: "Beside the page (from 1081px)",
  render: () => (
    <SidePanelProvider>
      <Opener panelKey="docs-example-shipping" label="Open the shipping panel" />
      <SidePanel
        panelKey="docs-example-shipping"
        label="Shipping for the Akrapovič exhaust"
        title="Shipping"
        actions={<Button variant="quiet">Full page</Button>}
      >
        <div className="grid gap-2 py-4">
          <p>{LISTINGS.exhaust.title}</p>
          <div>
            <DataRow label="Ships from" value={LISTINGS.exhaust.location} />
            <DataRow label="Shipping" value="$45.00" />
            <DataRow label="Arrives" value="3 to 5 days after it ships" />
          </div>
        </div>
      </SidePanel>
    </SidePanelProvider>
  ),
};
