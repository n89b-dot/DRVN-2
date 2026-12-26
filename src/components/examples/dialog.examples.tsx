"use client";

import { useState } from "react";

import { BottomSheet, Button, Dialog } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/Dialog", component: Dialog } satisfies ExampleMeta;

function OpenDialog({ align }: { align: "center" | "end" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        {align === "center" ? "Open a centred dialog" : "Open a dialog from the bottom"}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} label="Shipping for the TE37 wheels" align={align} className="p-6">
        <p>Shipped by the seller from Austin, TX. Free shipping on this part.</p>
      </Dialog>
    </>
  );
}

export const Default: Example = {
  name: "Centred, as every dialog opens",
  render: () => <OpenDialog align="center" />,
};

export const Bottom: Example = {
  name: "At the foot of the screen (align=\"end\"), where a panel has to sit there",
  render: () => <OpenDialog align="end" />,
};

/**
 * A dialog opened from inside a bottom sheet: focus, Escape and the page's
 * scroll lock belong to the top one. e2e/remediation-security.spec.ts drives
 * this example by its labels, so keep them.
 */
function NestedDialogs() {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <>
      <Button variant="ghost" onClick={() => setOuter(true)}>
        Open nested dialog example
      </Button>
      <BottomSheet open={outer} onClose={() => setOuter(false)} label="Outer example" title="Outer example">
        <Button variant="ghost" onClick={() => setInner(true)}>
          Open inner example
        </Button>
        <Dialog open={inner} onClose={() => setInner(false)} label="Inner example" className="p-6">
          <p>This panel has no editable content.</p>
        </Dialog>
      </BottomSheet>
    </>
  );
}

export const Nested: Example = {
  name: "Opened from inside a bottom sheet",
  render: () => <NestedDialogs />,
};
