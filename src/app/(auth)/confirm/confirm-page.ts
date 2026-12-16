import { createHash } from "node:crypto";

/**
 * The page's one stylesheet (7.2): the sign-in frame's look, drawn without
 * the app's, which this page never loads. Its policy stays `default-src
 * 'none'` and allows this exact text by its hash and nothing else: no
 * fonts, images or scripts. The colours are the Tuner tokens'
 * (src/app/styles/00-tokens-base.css), light and dark.
 */
export const CONFIRM_CSS = [
  ":root{color-scheme:light dark;--canvas:#ececea;--raised:#f8f8f7;--ink:#0b0b0b;--dim:#636361;--on-ink:#f8f8f7;--signal:#ee3124}",
  "@media (prefers-color-scheme:dark){:root{--canvas:#0a0a0a;--raised:#131313;--ink:#f3f3f1;--dim:#949491;--on-ink:#0a0a0a;--signal:#ff4a3d}}",
  "*{box-sizing:border-box}",
  "body{margin:0;min-height:100dvh;background:var(--canvas);color:var(--ink);font:16px/1.5 -apple-system,\"Helvetica Neue\",sans-serif}",
  "header{display:flex;align-items:center;min-height:72px;padding:0 16px;font-size:20px}",
  ".wordmark{display:inline-flex;align-items:baseline;font-weight:600;letter-spacing:-0.03em}",
  ".wordmark::after{content:\"\";align-self:baseline;width:6px;height:6px;margin-left:3px;border-radius:50%;background:var(--signal)}",
  "main{display:grid;gap:24px;width:calc(100% - 32px);max-width:560px;margin:16px auto 40px;padding:24px 20px;border-radius:24px;background:var(--raised)}",
  "@media (min-width:641px){header{padding:0 32px}main{margin-top:40px;padding:32px}}",
  "h1{margin:0;font-size:32px;line-height:1.1;font-weight:600;letter-spacing:-0.02em;color:var(--dim)}",
  "h1 strong{color:var(--ink);font-weight:600}",
  "p{margin:12px 0 0;color:var(--dim)}",
  "form{margin:0}",
  "button{width:100%;min-height:44px;padding:8px 20px;border:0;border-radius:999px;background:var(--ink);color:var(--on-ink);font:inherit;font-weight:600;cursor:pointer}",
  "button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}",
].join("");

/** The page's whole policy: nothing loads but the stylesheet above. */
export const CONFIRM_CSP = `default-src 'none'; style-src 'sha256-${createHash("sha256").update(CONFIRM_CSS).digest("base64")}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`;
