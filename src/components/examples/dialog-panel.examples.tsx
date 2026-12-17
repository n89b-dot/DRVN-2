"use client";

import { useState } from "react";

import { Button, Dialog, DialogActions, DialogPanel, Note } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/DialogPanel", component: DialogPanel } satisfies ExampleMeta;

function OpenPanel() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        Open a dialog panel
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} label="Pause this listing" align="center">
        <DialogPanel>
          <h2 className="text-body font-semibold">Pause this listing?</h2>
          <p className="mt-2 text-ink-3">Buyers stop seeing it until you put it back.</p>
          <DialogActions>
            <Button variant="live" onClick={() => setOpen(false)}>
              Pause it
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Keep it live
            </Button>
          </DialogActions>
          <Note>Saves and offers stay where they are.</Note>
        </DialogPanel>
      </Dialog>
    </>
  );
}

export const Default: Example = {
  name: "Heading, body, buttons and a note",
  render: () => <OpenPanel />,
};
