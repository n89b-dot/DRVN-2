import { Button, DialogActions } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Dialogs and sheets/DialogActions", component: DialogActions } satisfies ExampleMeta;

export const Default: Example = {
  name: "Confirm and cancel",
  render: () => (
    <div className="max-w-[480px]">
      <DialogActions>
        <Button variant="live">Send offer</Button>
        <Button variant="ghost">Cancel</Button>
      </DialogActions>
    </div>
  ),
};
