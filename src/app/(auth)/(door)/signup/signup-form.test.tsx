import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../actions", () => ({ signup: vi.fn(), resendSignupEmail: vi.fn() }));
vi.mock("../../oauth-button", () => ({ OAuthButton: ({ next }: { next?: string }) => <a data-oauth-next={next ?? ""}>Google</a> }));

import { SignupForm } from "./signup-form";

// F-3: "Add your car" links to /signup?next=/garage; the form posts that
// destination with the account, keeps it on the switch to sign-in, and hands
// it to Google sign-in too.
describe("sign-up keeps the return target (F-3)", () => {
  it("posts next=/garage and carries it to Sign in and Google", () => {
    const html = renderToStaticMarkup(<SignupForm next="/garage" google />);
    expect(html).toMatch(/<input type="hidden" name="next" value="\/garage"\/>/);
    expect(html).toContain('href="/login?next=%2Fgarage"');
    expect(html).toContain('data-oauth-next="/garage"');
  });

  it("posts no destination when there is none", () => {
    const html = renderToStaticMarkup(<SignupForm />);
    expect(html).not.toContain('name="next"');
  });
});

// 7.2: once the link has gone out, the form says where it went and offers
// it again after a wait, with the destination kept.
describe("check your email (7.2)", () => {
  it("names the address, goes back to sign in, and waits before sending again", async () => {
    const { CheckEmail, RESEND_WAIT_SECONDS } = await import("./signup-form");
    const html = renderToStaticMarkup(<CheckEmail email="new@drvn.test" next="/garage" carry="?next=%2Fgarage" />);
    expect(html).toContain("Check");
    expect(html).toContain("We sent a link to new@drvn.test.");
    expect(html).toContain('href="/login?next=%2Fgarage"');
    expect(html).toMatch(/<input type="hidden" name="email" value="new@drvn.test"\/>/);
    expect(html).toMatch(/<input type="hidden" name="next" value="\/garage"\/>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*Send it again/);
    expect(html).toContain(`You can send it again in ${RESEND_WAIT_SECONDS} seconds.`);
    // Nothing black on this page: the way on is in the email.
    expect(html).not.toContain("btn--live");
  });

  it("gives someone who joined before the way out, the same for everyone, keeping the destination", async () => {
    const { CheckEmail } = await import("./signup-form");
    const html = renderToStaticMarkup(<CheckEmail email="new@drvn.test" next="/garage" carry="?next=%2Fgarage" />);
    const text = html.replace(/<[^>]+>/g, "").replace(/&#x27;|&apos;/g, "'");
    expect(text).toContain("No email after a few minutes? Check spam. If you've joined before, sign in or reset your password.");
    expect(html).toMatch(/<a[^>]*href="\/login\?next=%2Fgarage"[^>]*>sign in<\/a>/);
    expect(html).toMatch(/<a[^>]*href="\/login\/forgot\?next=%2Fgarage"[^>]*>reset your password<\/a>/);
  });
});
