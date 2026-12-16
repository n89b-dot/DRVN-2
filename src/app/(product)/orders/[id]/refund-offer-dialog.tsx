"use client";

import { useState } from "react";

import { Button, Dialog, DialogActions, DialogPanel, SectionLabel } from "@/components/ui";

import { RefundOfferForm } from "./disputes";

/** The seller's answer to a dispute, from the top of the order: "Offer a
 *  refund" opens the amount in a dialog. Money moves only once the buyer
 *  accepts; the form is the dispute's own (RefundOfferForm). */
export function RefundOfferDialog({
  orderId,
  totalCents,
  variant,
}: {
  orderId: string;
  totalCents: number;
  /** Black when it is the order's next move; grey beside another. */
  variant?: "live";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        Offer a refund
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} label="Offer a refund">
        <DialogPanel>
          <SectionLabel variant="heading">Offer a refund</SectionLabel>
          <div className="mt-4">
            <RefundOfferForm orderId={orderId} totalCents={totalCents} />
          </div>
          <DialogActions>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Not now
            </Button>
          </DialogActions>
        </DialogPanel>
      </Dialog>
    </>
  );
}
