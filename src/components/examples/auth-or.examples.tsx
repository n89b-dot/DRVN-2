import { AuthOr, Button } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/AuthOr", component: AuthOr } satisfies ExampleMeta;

export const Default: Example = {
  name: "Between the form's button and the other way in",
  render: () => (
    <div className="grid max-w-[480px] gap-6">
      <Button variant="live">Sign in</Button>
      <AuthOr />
      <Button variant="ghost">Continue with Google</Button>
    </div>
  ),
};
