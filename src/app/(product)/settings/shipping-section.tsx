"use client";

import { useActionState, useTransition } from "react";

import { AddressFields, addressWords, type AddressFieldNames } from "@/components/commerce";
import { ActionFooter, Badge, Button, FieldError, FieldHint, FieldRow, TextField, useFieldErrors } from "@/components/ui";
import {
  saveFulfillmentProfile,
  type FulfillmentState,
} from "@/features/commerce/fulfillment-actions";

/**
 * Settings → Shipping — the seller's private ship-from profile (0051).
 * One address + handling time; DRVN Shipping rates and labels come from it.
 * Deliberately not the public shop location: this is fulfilment data buyers
 * never see.
 */
export type ShippingProfileValues = {
  ship_from_name: string;
  company: string;
  street1: string;
  street2: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  phone: string;
  default_handling_days: number;
  verified: boolean;
};

export function ShippingSection({
  initial,
  integratedShipping,
}: {
  initial: ShippingProfileValues | null;
  integratedShipping: boolean;
}) {
  const [state, action, pending] = useActionState<FulfillmentState, FormData>(
    saveFulfillmentProfile,
    {}
  );
  const [, startSave] = useTransition();
  // A missing or wrong field says so on its own line, in the server's words.
  const fields = useFieldErrors({ words: SHIP_FROM_WORDS });

  return (
    <div className="grid gap-4">
      {initial ? (
        <p>{initial.verified ? <Badge tone="ok">Address verified</Badge> : <Badge tone="muted">Not verified</Badge>}</p>
      ) : null}
      <FieldHint className="max-w-[62ch]">
        Private to you — buyers never see this address. It&apos;s what shipping
        rates and labels are calculated from
        {integratedShipping ? "" : " once DRVN Shipping is available"}.
      </FieldHint>
      <form
        action={action}
        {...fields.form}
        onSubmit={(event) => {
          // Sent from here, not as the form's own action: React empties a
          // form after its action runs, which lost everything typed when a
          // save was refused. Sent this way, what was typed stays.
          event.preventDefault();
          if (fields.refuses(event)) return;
          const data = new FormData(event.currentTarget);
          startSave(() => action(data));
        }}
        className="grid gap-3"
      >
        {/* The one address form, as at checkout. Its names are the ones
            `readFulfillmentFields` reads. */}
        <AddressFields
          idPrefix="ship-from"
          names={SHIP_FROM_NAMES}
          errors={fields.errors}
          values={{
            name: initial?.ship_from_name,
            company: initial?.company,
            line1: initial?.street1,
            line2: initial?.street2,
            city: initial?.city,
            state: initial?.state,
            postalCode: initial?.postal_code,
            country: initial?.country,
          }}
          fieldClassName="!mb-0"
        />
        <FieldRow>
          <TextField
            id="ship-phone"
            label="Phone (carriers may require it)"
            name="phone"
            type="tel"
            defaultValue={initial?.phone ?? ""}
            autoComplete="tel"
            className="!max-w-none"
            fieldClassName="!mb-0"
          />
          <TextField
            id="ship-handling"
            label="Handling time (days)"
            name="default_handling_days"
            type="number"
            min={1}
            max={10}
            defaultValue={String(initial?.default_handling_days ?? 2)}
            required
            className="!max-w-none"
            fieldClassName="!mb-0"
            error={fields.errors.default_handling_days}
            hint="How long you need to get a sold part boxed and to the carrier."
          />
        </FieldRow>
        {state.error && (
          <FieldError aria-live="polite">
            {state.error}
          </FieldError>
        )}
        <ActionFooter
          status={state.ok ? { kind: "ok", message: state.ok } : null}
        >
          <Button type="submit" variant="live" loading={pending} pendingLabel="Saving…">
            Save shipping details
          </Button>
        </ActionFooter>
      </form>
    </div>
  );
}

/** The names `readFulfillmentFields` reads an address from. */
const SHIP_FROM_NAMES: AddressFieldNames = {
  name: "ship_from_name",
  company: "company",
  line1: "street1",
  line2: "street2",
  city: "city",
  state: "state",
  postalCode: "postal_code",
  country: "country",
};

const HANDLING_RULE = "Handling time must be between 1 and 10 days.";

/** The server's own sentences (`readFulfillmentFields`), by field name. */
const SHIP_FROM_WORDS = {
  ...addressWords(SHIP_FROM_NAMES),
  default_handling_days: { missing: HANDLING_RULE, wrong: HANDLING_RULE, low: HANDLING_RULE, high: HANDLING_RULE },
};
