import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/page-context", () => ({ getViewer: async () => ({ id: "u1", email: "someone@gmail.test" }) }));
vi.mock("./actions", () => ({ logout: vi.fn() }));

import { AuthFrame } from "@/components/ui";

import OnboardingLayout from "./onboarding/layout";

// Readiness N50, 7.2: the sign-in pages have one main landmark, around the
// form; the bar and "For sale now" stay outside it.
describe("the sign-in frame's landmarks", () => {
  it("renders exactly one main, around the page, with the aside outside it", () => {
    const html = renderToStaticMarkup(
      <AuthFrame bar={<nav aria-label="DRVN">bar</nav>} aside={<p>parts</p>} asideLabel="For sale now">
        <h1>Welcome back.</h1>
      </AuthFrame>,
    );
    expect(html.match(/<main\b/g)).toHaveLength(1);
    expect(html).toContain('<main id="main" class="authframe__form"><h1>Welcome back.</h1></main>');
    expect(html.indexOf('aria-label="DRVN"')).toBeLessThan(html.indexOf("<main"));
    expect(html.indexOf('aria-label="For sale now"')).toBeGreaterThan(html.indexOf("</main>"));
  });

  it("no page in the frame adds a main of its own", () => {
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name)) pages.push(full);
      }
    };
    walk(__dirname);
    expect(pages.length).toBeGreaterThan(5);
    for (const page of pages) expect(readFileSync(page, "utf8"), page).not.toMatch(/<main\b/);
  });
});

// Readiness N40: onboarding has no Close, so an account that can't finish
// needs a way out that doesn't loop back here.
describe("onboarding way out", () => {
  it("always offers sign-out, naming the account", async () => {
    const html = renderToStaticMarkup(await OnboardingLayout({ children: <p>step</p> }));
    // One line at every width: the email can end in an ellipsis (it has its
    // own box, with the whole address as its title); Sign out stays whole.
    expect(html).toMatch(/Not <span class="authbar__email" title="someone@gmail.test">someone@gmail.test<\/span>\?<\/span><button[^>]*>Sign out<\/button>/);
    // The wordmark goes nowhere: a link would only loop back here.
    expect(html).not.toMatch(/<a[^>]*>\s*<span class="wordmark/);
  });
});
