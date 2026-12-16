import { ActionDialog, type ActionDialogState } from "@/components/commerce";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/ActionDialog", component: ActionDialog } satisfies ExampleMeta;

/** Nothing runs here: every action answers that it is an example. */
const example = async (): Promise<ActionDialogState> => ({ error: "This is an example; nothing was sent." });

export const Default: Example = {
  name: "Force refund: money out, no way back",
  render: () => (
    <ActionDialog
      action={example}
      title="Force refund"
      trigger="Force refund"
      hidden={{ order_id: "a1b2c3d4" }}
      confirmNote="Refunds the buyer. No transfer has been made yet, so nothing needs reclaiming. $3,520.00 remains refundable."
      fields={[
        { kind: "amount", label: "Amount (USD)", hint: "Blank = refund everything left." },
        { kind: "reason" },
      ]}
      submitLabel="Refund"
      cannotUndo
    />
  ),
};

export const WithAWayBack: Example = {
  name: "Suspend: lifted from the same record",
  render: () => (
    <ActionDialog
      action={example}
      title="Suspend Tommy Lindqvist"
      trigger="Suspend"
      hidden={{ user_id: "e5f6a7b8" }}
      confirmNote="Their listings come down and they can't buy, sell or message until it is lifted."
      fields={[{ kind: "reason", label: "Reason (sent to them, and kept in the audit log)" }]}
      submitLabel="Suspend user"
    />
  ),
};

export const Choice: Example = {
  name: "An answer nobody gives by default",
  render: () => (
    <ActionDialog
      action={example}
      title="Close recovery case"
      trigger="Close case"
      hidden={{ recovery_id: "c9d0e1f2" }}
      fields={[
        { kind: "select", name: "outcome", label: "Outcome", placeholder: "Choose an outcome", options: [{ value: "recovered", label: "Recovered" }, { value: "written_off", label: "Written off" }] },
        { kind: "reason" },
      ]}
      submitLabel="Close case"
      cannotUndo
    />
  ),
};
