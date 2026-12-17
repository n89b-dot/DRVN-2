import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { AUTH_SUBJECTS, AUTH_TEMPLATES, authSample, authTemplateFile, type AuthSample } from "./auth-templates";

const DIR = join(process.cwd(), "supabase/templates");
const SAMPLE: AuthSample = {
  fields: { SiteURL: "https://drvn.example", TokenHash: "pkce_abc", RedirectTo: "https://drvn.example/garage", Email: "old@example.test", NewEmail: "new@example.test" },
  data: {},
};

describe("the sign-in emails are the one template (7.3d)", () => {
  it.each(AUTH_TEMPLATES)("supabase/templates/%s.html is written from auth-templates.ts", (template) => {
    const file = join(DIR, `${template}.html`);
    const fresh = authTemplateFile(template);
    if (process.env.UPDATE_EMAIL_TEMPLATES) writeFileSync(file, fresh);
    expect(readFileSync(file, "utf8"), `${template}.html is out of date: run UPDATE_EMAIL_TEMPLATES=1 npx vitest run src/lib/email/auth-templates.test.ts`).toBe(fresh);
  });

  it("each subject is the one config.toml gives Supabase", () => {
    const config = readFileSync(join(process.cwd(), "supabase/config.toml"), "utf8");
    for (const [template, subject] of Object.entries(AUTH_SUBJECTS)) {
      expect(config).toMatch(new RegExp(`subject = "${subject}"\\s*\\ncontent_path = "\\./supabase/templates/${template}\\.html"`));
    }
  });

  it("keeps every link type /confirm knows, with Supabase's own placeholders", () => {
    expect(authTemplateFile("magic-link")).toContain('href="{{ .SiteURL }}/confirm?token_hash={{ .TokenHash }}&amp;type=magiclink&amp;next=%2Forders"');
    expect(authTemplateFile("confirm-signup")).toContain('href="{{ .SiteURL }}/confirm?token_hash={{ .TokenHash }}&amp;type=email&amp;next=%2Forders"');
    expect(authTemplateFile("confirm-signup")).toContain('href="{{ .SiteURL }}/confirm?token_hash={{ .TokenHash }}&amp;type=email&amp;flow=signup&amp;redirect_to={{ .RedirectTo }}"');
    expect(authTemplateFile("recovery")).toContain('href="{{ .SiteURL }}/confirm?token_hash={{ .TokenHash }}&amp;type=recovery"');
    expect(authTemplateFile("email-change")).toContain('href="{{ .SiteURL }}/confirm?token_hash={{ .TokenHash }}&amp;type=email_change&amp;redirect_to={{ .RedirectTo }}"');
    expect(authTemplateFile("email-change")).toContain("from {{ .Email }} to {{ .NewEmail }}");
  });

  it("the guest's and the member's sign-up emails are each a whole email of their own", () => {
    const file = authTemplateFile("confirm-signup");
    expect(file).toMatch(/^\{\{ if \.Data\.drvn_guest \}\}\n<!DOCTYPE html>[\s\S]*Open your DRVN orders[\s\S]*\{\{ else \}\}\n<!DOCTYPE html>[\s\S]*Confirm your email[\s\S]*\{\{ end \}\}\n$/);
    expect(authSample("confirm-signup", { ...SAMPLE, data: { drvn_guest: true } })).not.toContain("Confirm your email and sign in");
    expect(authSample("confirm-signup", SAMPLE)).not.toContain("Securely access your orders");
  });

  it("never says the seller is paid on the day the order is marked delivered: the payout day comes from the setting, when the app sends it", () => {
    for (const template of ["magic-link", "confirm-signup"] as const) {
      const file = authTemplateFile(template);
      expect(file).not.toContain("and the seller will be paid");
      expect(file).toContain("{{ if .Data.drvn_auto_confirm_date }}");
      expect(file).toContain("{{ if .Data.drvn_payout_date }} The seller&#39;s payment can be released from {{ .Data.drvn_payout_date }}.{{ end }}");
    }
    expect(authSample("magic-link", SAMPLE)).not.toContain("Has your order arrived?");
  });

  it("gives the last day to report a problem as its own date, before the seller's payment (Round 9, 14)", () => {
    const warned = authSample("magic-link", {
      ...SAMPLE,
      data: { drvn_auto_confirm_date: "21 December 2026", drvn_report_by_date: "20 January 2027", drvn_payout_date: "20 February 2027" },
    });
    expect(warned).toContain(
      "report a problem before 21 December 2026. On that date we&#39;ll mark the order delivered. You can still report a problem until 20 January 2027. The seller&#39;s payment can be released from 20 February 2027."
    );
    // Never "30 days after" a sentence about the payout.
    expect(warned).not.toMatch(/paid on|30 days after that/);
    // Without the date it still counts from delivery, not from the payout.
    expect(authSample("magic-link", { ...SAMPLE, data: { drvn_auto_confirm_date: "21 December 2026", drvn_payout_date: "20 February 2027" } })).toContain(
      "mark the order delivered. You can still report a problem for 30 days after it&#39;s marked delivered. The seller&#39;s payment"
    );
  });

  it("draws the wordmark, one black button, dark mode and a footer saying why it was sent", () => {
    for (const template of AUTH_TEMPLATES) {
      const html = authSample(template, SAMPLE);
      expect(html).toMatch(/DRVN<span class="x-dot"/);
      expect(html.match(/<a class="x-btn"/g)).toHaveLength(1);
      expect(html).toContain("@media (prefers-color-scheme: dark)");
      expect(html).toMatch(/class="x-foot[^>]*>Sent by DRVN /);
    }
  });
});
