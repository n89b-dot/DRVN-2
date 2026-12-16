import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({ completeOnboarding: vi.fn(), logout: vi.fn() }));
vi.mock("@/app/(product)/garage/actions", () => ({ createCar: vi.fn() }));

import { OnboardingCar } from "./car/onboarding-car";
import { OnboardingForm } from "./onboarding-form";

// R69-age: asked here only when sign-up or checkout didn't record it.
describe("onboarding 18+ confirmation", () => {
  it("asks a first Google sign-in, as a required box", () => {
    const html = renderToStaticMarkup(<OnboardingForm askAge />);
    expect(html).toContain("18 or over");
    const box = html.match(/<input[^>]*name="age_confirmed"[^>]*>/)?.[0] ?? "";
    expect(box).toContain('type="checkbox"');
    expect(box).toContain('value="yes"');
    expect(box).toContain("required");
  });

  it("doesn't ask an account that already confirmed", () => {
    const html = renderToStaticMarkup(<OnboardingForm />);
    expect(html).not.toContain("age_confirmed");
  });
});

// F-3, 7.2: two steps. The handle step's one button goes on to the car,
// carrying any destination; the car step adds the car or skips, and both
// go on to the destination.
describe("onboarding in two steps (F-3, 7.2)", () => {
  it("step 1 has one black button, on to the car, with the destination in the form", () => {
    const html = renderToStaticMarkup(<OnboardingForm next="/garage" />);
    expect(html).toContain("1 of 2");
    expect(html.match(/btn--live/g)).toHaveLength(1);
    expect(html).toContain("Next: your car");
    expect(html).toMatch(/<input type="hidden" name="next" value="\/garage"\/>/);
    expect(html).not.toContain("Skip");
  });

  it("step 2 without a destination: Add my car, or Skip, just browsing to Home", () => {
    const html = renderToStaticMarkup(<OnboardingCar />);
    expect(html).toContain("2 of 2");
    expect(html).toContain("you drive?");
    expect(html.match(/btn--live/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*btn--live[^>]*>[\s\S]*Add my car/);
    expect(html).toMatch(/<a[^>]*href="\/home"[^>]*>Skip, just browsing<\/a>/);
    expect(html).not.toContain('name="next"');
  });

  it("step 2 with a destination: both go on to it", () => {
    const html = renderToStaticMarkup(<OnboardingCar next="/listings/abc?action=offer" />);
    expect(html).toMatch(/<input type="hidden" name="next" value="\/listings\/abc\?action=offer"\/>/);
    expect(html).toMatch(/<a[^>]*href="\/listings\/abc\?action=offer"[^>]*>Skip for now<\/a>/);
    expect(html).not.toContain("just browsing");
  });
});
