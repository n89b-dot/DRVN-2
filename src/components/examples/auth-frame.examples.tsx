import { AuthFrame, AuthHead, AuthOr, Button, TextField, Wordmark } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/**
 * One example only: the frame's block is the page's `<main id="main">`,
 * which may appear once on a page. Onboarding's step is in AuthHead's.
 */
export default { title: "Page frame/AuthFrame", component: AuthFrame, parameters: { layout: "fullscreen" } } satisfies ExampleMeta;

const bar = (
  <div className="flex min-h-[56px] items-center px-4">
    <Wordmark />
  </div>
);

export const Default: Example = {
  name: "Sign in: the form in one white block, something beside it from 1024px",
  render: () => (
    <AuthFrame
      bar={bar}
      asideLabel="Beside the form"
      aside={<p className="text-ink-3">The sign-in pages put four parts for sale here.</p>}
    >
      <AuthHead title={<><strong>Welcome</strong> back.</>} lede="Your garage, your listings, your orders — one sign-in." />
      <form className="grid gap-4">
        <TextField id="example-auth-email" label="Email" type="email" placeholder="you@somewhere" className="!max-w-none" />
        <Button variant="live">Sign in</Button>
      </form>
      <AuthOr />
      <Button variant="ghost">Continue with Google</Button>
    </AuthFrame>
  ),
};
