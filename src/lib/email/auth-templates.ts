/**
 * The four sign-in emails (supabase/templates/*.html), in the one email
 * template (./layout.ts, 7.3d).
 *
 * Supabase Auth sends these, not the app: it reads each file as a Go
 * template and fills in `{{ .SiteURL }}`, `{{ .TokenHash }}` and the rest.
 * So the files are written from here (auth-templates.test.ts checks they
 * match, and `UPDATE_EMAIL_TEMPLATES=1` rewrites them), and the hosted
 * projects only change when someone loads the files into Supabase's own
 * settings. Supabase sends them as HTML only; there is no plain text.
 *
 * The same words can be drawn with sample values instead of the Go
 * placeholders (`authSample`), for the pictures and the tests.
 */
import { mailHtml, type MailBlock, type MailContent } from "./layout";

export const AUTH_TEMPLATES = ["magic-link", "confirm-signup", "recovery", "email-change"] as const;
export type AuthTemplate = (typeof AUTH_TEMPLATES)[number];

/** The subjects are set beside the files, in supabase/config.toml and the dashboard. */
export const AUTH_SUBJECTS: Record<AuthTemplate, string> = {
  "magic-link": "Your DRVN order access link",
  "confirm-signup": "Confirm your email for DRVN",
  recovery: "Reset your DRVN password",
  "email-change": "Confirm your new DRVN email",
};

type Field = "SiteURL" | "TokenHash" | "RedirectTo" | "Email" | "NewEmail";

/** What a template can ask of whoever fills it in: Supabase (the file) or a sample. */
type Fill = {
  field: (name: Field) => string;
  /** A value the app set on the account's metadata (`.Data`). */
  data: (key: string) => string;
  /** `text` only when the account's metadata has `key`. */
  ifData: (key: string, text: string) => string;
  /** `text` when the account's metadata has `key`, else `otherwise`. */
  ifDataElse: (key: string, text: string, otherwise: string) => string;
  /** `blocks` only when the account's metadata has `key`. */
  whenData: (key: string, blocks: MailBlock[]) => MailBlock[];
  /** One whole email for a guest buyer, another for a member. */
  guestOr: (guest: () => string, member: () => string) => string;
};

const GO: Fill = {
  field: (name) => `{{ .${name} }}`,
  data: (key) => `{{ .Data.${key} }}`,
  ifData: (key, text) => `{{ if .Data.${key} }}${text}{{ end }}`,
  ifDataElse: (key, text, otherwise) => `{{ if .Data.${key} }}${text}{{ else }}${otherwise}{{ end }}`,
  whenData: (key, blocks) => [{ when: `.Data.${key}`, blocks }],
  guestOr: (guest, member) => `{{ if .Data.drvn_guest }}\n${guest()}\n{{ else }}\n${member()}\n{{ end }}\n`,
};

export type AuthSample = {
  fields: Record<Field, string>;
  data: Record<string, string | boolean | null | undefined>;
};

function sampleFill(sample: AuthSample): Fill {
  const has = (key: string) => Boolean(sample.data[key]);
  return {
    field: (name) => sample.fields[name],
    data: (key) => String(sample.data[key] ?? ""),
    ifData: (key, text) => (has(key) ? text : ""),
    ifDataElse: (key, text, otherwise) => (has(key) ? text : otherwise),
    whenData: (key, blocks) => (has(key) ? blocks : []),
    guestOr: (guest, member) => (has("drvn_guest") ? guest() : member()),
  };
}

const confirmLink = (fill: Fill, query: string) => `${fill.field("SiteURL")}/confirm?token_hash=${fill.field("TokenHash")}&${query}`;

/** The warning a guest gets three days before an untracked order is marked
 *  delivered (auto-confirm-email.ts sets the dates). The last day to report
 *  a problem is its own date, said before the seller's payment, which is
 *  only when it can be released, not a promise it is paid that day. */
function arrived(fill: Fill): MailBlock[] {
  return fill.whenData("drvn_auto_confirm_date", [{
    ask: {
      title: "Has your order arrived?",
      text: `If it has, there is nothing you need to do. If it hasn't, or something is wrong with it, open your orders and report a problem before ${fill.data("drvn_auto_confirm_date")}. On that date we'll mark the order delivered.${fill.ifDataElse("drvn_report_by_date", ` You can still report a problem until ${fill.data("drvn_report_by_date")}.`, " You can still report a problem for 30 days after it's marked delivered.")}${fill.ifData("drvn_payout_date", ` The seller's payment can be released from ${fill.data("drvn_payout_date")}.`)}`,
    },
  }]);
}

const ORDER_FOOTER = ["Sent by DRVN to the address an order was placed with."];

function content(template: AuthTemplate, fill: Fill, guest: boolean): MailContent {
  const subject = AUTH_SUBJECTS[template];
  switch (template) {
    case "magic-link":
      return {
        subject,
        statement: [{ text: "Open your DRVN orders" }],
        blocks: [
          { button: { label: "Securely access your orders", href: confirmLink(fill, "type=magiclink&next=%2Forders") } },
          ...arrived(fill),
          { p: "Use it to see your order, track delivery, message the seller or report a problem." },
          { small: "This single-use link expires in one hour. If you did not request it, ignore this email." },
        ],
        footer: ORDER_FOOTER,
      };
    case "confirm-signup":
      return guest
        ? {
            subject,
            statement: [{ text: "Open your DRVN orders" }],
            blocks: [
              { button: { label: "Securely access your orders", href: confirmLink(fill, "type=email&next=%2Forders") } },
              ...arrived(fill),
              { p: "You placed an order on DRVN with this email address. This link opens your orders and confirms the address, so you can track delivery, message the seller or report a problem." },
              { small: "This single-use link expires in one hour. If you did not place an order, ignore this email." },
            ],
            footer: ORDER_FOOTER,
          }
        : {
            subject,
            statement: [{ text: "Confirm your email" }],
            blocks: [
              { p: "You signed up to DRVN with this address. Open the link to finish setting up your account." },
              { button: { label: "Confirm your email and sign in", href: confirmLink(fill, `type=email&flow=signup&redirect_to=${fill.field("RedirectTo")}`) } },
              { small: "This link expires in one hour. If you did not sign up, ignore this email. The account stays unconfirmed and nobody can sign in to it." },
            ],
            footer: ["Sent by DRVN because this address was used to sign up."],
          };
    case "recovery":
      return {
        subject,
        statement: [{ text: "Reset your DRVN password" }],
        blocks: [
          { p: "Someone asked to reset the password for this DRVN account. The link works once, on any device, and expires in one hour." },
          { button: { label: "Choose a new password", href: confirmLink(fill, "type=recovery") } },
          { small: "If you did not ask, ignore this email. Your password stays the same." },
        ],
        footer: ["Sent by DRVN because a password reset was asked for."],
      };
    case "email-change":
      return {
        subject,
        statement: [{ text: "Confirm your new sign-in email" }],
        blocks: [
          { p: `Someone asked to change the sign-in email for a DRVN account from ${fill.field("Email")} to ${fill.field("NewEmail")}. This email goes to both addresses. The change happens only after both links are opened. The link works once, on any device, and expires in one hour.` },
          { button: { label: "Confirm the change", href: confirmLink(fill, `type=email_change&redirect_to=${fill.field("RedirectTo")}`) } },
          { small: "If you did not ask for this, do not open the link, and change your password in Settings." },
        ],
        footer: ["Sent by DRVN because a change of sign-in email was asked for."],
      };
  }
}

function render(template: AuthTemplate, fill: Fill): string {
  if (template === "confirm-signup") {
    return fill.guestOr(() => mailHtml(content(template, fill, true)), () => mailHtml(content(template, fill, false)));
  }
  return `${mailHtml(content(template, fill, false))}\n`;
}

/** The file Supabase Auth reads, with its Go placeholders. */
export function authTemplateFile(template: AuthTemplate): string {
  return render(template, GO);
}

/** The email as a reader gets it, with sample values filled in. */
export function authSample(template: AuthTemplate, sample: AuthSample): string {
  return render(template, sampleFill(sample));
}
