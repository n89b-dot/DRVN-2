import { execFile } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { assertAccessible } from "./accessibility";
import { confirmAdminAuthenticator } from "./fixtures";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = () => createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const execFileAsync = promisify(execFile);
async function fixture() {
  const email = `e2e-remediation-${randomUUID()}@drvn.test`;
  const password = `Test-${randomUUID()}!`;
  const client = admin();
  const { data, error } = await client.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error || new Error("Missing test user");
  const profile = await client.from("profiles").update({ username: `test${randomUUID().replaceAll("-", "").slice(0, 18)}` }).eq("id", data.user.id);
  if (profile.error) throw profile.error;
  return { client, email, password, id: data.user.id };
}
function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.toUpperCase().replaceAll("=", "")].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  return ((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).toString().padStart(6, "0");
}

test("admin access requires TOTP and respects membership revocation", async ({ page }) => {
  const user = await fixture();
  const operator = await fixture();
  try {
    const operatorGrant = await operator.client.from("admin_users").insert({ user_id: operator.id }); if (operatorGrant.error) throw operatorGrant.error;
    const grant = await user.client.from("admin_users").insert({ user_id: user.id }); if (grant.error) throw grant.error;
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(user.email);
    await page.getByLabel(/^password$/i).fill(user.password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await page.waitForURL(/\/home/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin-verify/);
    await page.getByRole("button", { name: "Set up authenticator" }).click();
    const key = page.locator("code"); await expect(key).toBeVisible();
    await page.getByLabel("Authenticator code").fill(totp((await key.textContent())!));
    await page.getByRole("button", { name: /Verify/ }).click();
    // N136: the console opens only once the operator confirms the authenticator.
    await confirmAdminAuthenticator(page, user.client, user.id, "/admin");
    await expect(page).toHaveURL(/\/admin$/);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await assertAccessible(page, "admin overview");
    await page.goto("/admin/settings");
    await expect(page.locator("main")).toBeVisible();
    await assertAccessible(page, "admin settings");
    await page.goto("/docs/components");
    const opener = page.getByRole("button", { name: "Open nested dialog example" });
    const outer = page.getByRole("dialog", { name: "Outer example", exact: true });
    // The page draws every component's live example, so the button can be on
    // screen before it answers a key. Press Enter until the dialog opens, and
    // never press again once it is open (focus would then be inside it).
    await expect(async () => {
      if (!(await outer.isVisible())) { await opener.focus(); await page.keyboard.press("Enter"); }
      await expect(outer).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    // A sheet's head comes first: its ×, then what the sheet holds.
    await page.keyboard.press("Tab");
    await expect(outer.getByRole("button", { name: "Close", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    const innerOpener = page.getByRole("button", { name: "Open inner example" }); await expect(innerOpener).toBeFocused();
    await page.keyboard.press("Enter");
    const inner = page.getByRole("dialog", { name: "Inner example", exact: true }); await expect(inner).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    expect(await inner.evaluate(element => element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape"); await expect(inner).not.toBeVisible(); await expect(outer).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden"); await expect(innerOpener).toBeFocused();
    await page.keyboard.press("Escape"); await expect(outer).not.toBeVisible(); await expect(opener).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");
    await page.goto("/admin");

    // Technical lost-factor recovery: a separate synthetic operator revokes
    // old admin tokens before removing the lost factor and requiring reenrollment.
    const recovery = await operator.client.rpc("begin_admin_mfa_recovery", { p_actor: operator.id, p_target: user.id, p_reason: "Disposable recovery drill; synthetic identity verified" });
    if (recovery.error) throw recovery.error;
    expect((await page.goto("/admin"))?.status()).toBe(404);
    const factors = await user.client.auth.admin.mfa.listFactors({ userId: user.id }); if (factors.error) throw factors.error;
    for (const factor of factors.data.factors) {
      const removed = await user.client.auth.admin.mfa.deleteFactor({ userId: user.id, id: factor.id }); if (removed.error) throw removed.error;
    }
    const epoch = await user.client.from("admin_users").select("sessions_valid_after").eq("user_id", user.id).single(); if (epoch.error) throw epoch.error;
    // JWT iat is measured in whole seconds; the recovered login must be newer.
    await expect.poll(() => Math.floor(Date.now() / 1000) > Date.parse(epoch.data.sessions_valid_after) / 1000).toBe(true);
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(user.email); await page.getByLabel(/^password$/i).fill(user.password);
    await page.getByRole("button", { name: /log in|sign in/i }).click(); await page.waitForURL(/\/home/);
    await page.goto("/admin"); await expect(page).toHaveURL(/\/admin-verify/);
    await page.getByRole("button", { name: "Set up authenticator" }).click();
    await expect(key).toBeVisible(); await page.getByLabel("Authenticator code").fill(totp((await key.textContent())!));
    await page.getByRole("button", { name: /Verify/ }).click();
    // The recovered member's new authenticator needs the operator's confirmation too.
    await confirmAdminAuthenticator(page, user.client, user.id, "/admin"); await expect(page).toHaveURL(/\/admin$/);
    const journal = await operator.client.from("admin_audit_log").insert({ actor_id: operator.id, action: "admin.mfa_recovery", subject_type: "user", subject_id: user.id, reason: "Synthetic factor reenrolled and stale admin token rejected", metadata: { operationId: recovery.data, phase: "completed" } }); if (journal.error) throw journal.error;
    const revoked = await user.client.from("admin_users").delete().eq("user_id", user.id); if (revoked.error) throw revoked.error;
    expect((await page.goto("/admin"))?.status()).toBe(404);
  } finally {
    const removed = await user.client.auth.admin.deleteUser(user.id); if (removed.error) throw removed.error;
    // Immutable audit rows intentionally retain their actor. Remove all access
    // rather than silently ignoring the audit foreign key during fixture cleanup.
    const membership = await operator.client.from("admin_users").delete().eq("user_id", operator.id); if (membership.error) throw membership.error;
    const banned = await operator.client.auth.admin.updateUserById(operator.id, { ban_duration: "876000h" }); if (banned.error) throw banned.error;
    const scrubbed = await operator.client.from("profiles").update({ username: null, display_name: "Retained test audit actor" }).eq("id", operator.id); if (scrubbed.error) throw scrubbed.error;
    const jobs = await operator.client.from("remediation_jobs").delete().eq("kind", "search").in("payload->>id", [user.id, operator.id]); if (jobs.error) throw jobs.error;
  }
});

test("captured email link signs in a fresh browser and cannot be reused", async ({ page, request }) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Captured mailbox belongs to the isolated local environment");
  const user = await fixture();
  try {
    const receiptKey = `access:${user.id}:/orders`;
    const queued = await user.client.rpc("enqueue_order_receipt", { p_buyer: user.id, p_destination: "/orders" });
    if (queued.error) throw queued.error;
    // Prioritize only this fixture; other suites may leave unrelated queued mail.
    const due = await user.client.from("remediation_jobs").update({ next_attempt_at: "2000-01-01T00:00:00Z" }).eq("dedup_key", receiptKey);
    if (due.error) throw due.error;
    const worker = await request.post("/api/jobs/transfers", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    expect([200, 503]).toContain(worker.status());
    const receipt = await user.client.from("remediation_jobs").select("status").eq("dedup_key", receiptKey).single();
    expect(receipt.error).toBeNull();
    expect(receipt.data?.status).toBe("completed");
    let messageId: string | undefined;
    await expect.poll(async () => {
      const inbox = await (await request.get("http://127.0.0.1:54324/api/v1/messages")).json();
      messageId = inbox.messages.find((m: { To: { Address: string }[] }) => m.To.some((recipient) => recipient.Address === user.email))?.ID;
      return Boolean(messageId);
    }).toBe(true);
    const message = await (await request.get(`http://127.0.0.1:54324/api/v1/message/${messageId}`)).json();
    const link = String(message.HTML).match(/href="([^"]+)"/)?.[1].replaceAll("&amp;", "&");
    expect(link).toContain("/confirm?token_hash=");
    await page.context().clearCookies();
    // Mail scanners may GET the link repeatedly without consuming it.
    expect((await request.get(link!)).status()).toBe(200);
    expect((await request.head(link!)).status()).toBe(200);
    await page.goto(link!);
    await page.getByRole("button", { name: "Continue to orders" }).click();
    await expect(page).toHaveURL(/\/orders$/);
    const token = new URL(link!).searchParams.get("token_hash")!;
    const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL!).origin;
    const crossOrigin = await request.post(`${origin}/confirm`, { headers: { origin: "https://invalid.example" }, form: { token_hash: token }, maxRedirects: 0 });
    expect(crossOrigin.status()).toBe(403);
    const reused = await request.post(`${origin}/confirm`, { headers: { origin }, form: { token_hash: token }, maxRedirects: 0 });
    expect(reused.headers().location).toContain("auth-error");
  } finally {
    await user.client.from("remediation_jobs").delete().eq("dedup_key", `access:${user.id}:/orders`);
    await user.client.auth.admin.deleteUser(user.id);
  }
});

test("delivered password reset succeeds once while reused and expired links fail clearly", async ({ browser, page, request }) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Mailpit and Auth expiry fixtures belong to the isolated local environment");
  const user = await fixture();
  const seenMessages = new Set<string>();

  async function recoveryLink() {
    let messageId: string | undefined;
    await expect.poll(async () => {
      const response = await request.get("http://127.0.0.1:54324/api/v1/messages");
      const inbox = await response.json();
      messageId = inbox.messages.find((message: { ID: string; To: { Address: string }[] }) =>
        !seenMessages.has(message.ID) && message.To.some((recipient) => recipient.Address === user.email)
      )?.ID;
      return Boolean(messageId);
    }).toBe(true);
    seenMessages.add(messageId!);
    const message = await (await request.get(`http://127.0.0.1:54324/api/v1/message/${messageId}`)).json();
    // The reset email links to /confirm with a token hash, not to Supabase's
    // verify endpoint: that link's PKCE code only worked in the browser that
    // asked for the reset.
    const link = String(message.HTML)
      .match(/href="([^"]*\/confirm\?token_hash=[^"]*)"/)?.[1]
      .replaceAll("&amp;", "&");
    expect(link).toContain("type=recovery");
    return link!;
  }

  /** Opens an emailed reset link and presses its one button. */
  async function openResetLink(target: typeof page, link: string) {
    await target.goto(link);
    await target.getByRole("button", { name: "Choose a new password" }).click();
  }

  async function requestReset() {
    await page.goto("/login/forgot");
    await page.getByLabel(/^email$/i).fill(user.email);
    await page.getByRole("button", { name: "Send the link" }).click();
    await expect(page.getByRole("status")).toContainText("If that address has an account");
    return recoveryLink();
  }

  try {
    const firstLink = await requestReset();
    // Opened where the reset was NOT asked for: a fresh browser, as when the
    // email is read on another device. A mail scanner's fetch uses nothing up.
    expect((await request.get(firstLink)).status()).toBe(200);
    await page.context().clearCookies();
    await openResetLink(page, firstLink);
    await expect(page).toHaveURL(/\/login\/reset$/);
    const newPassword = `Changed-${randomUUID()}!`;
    await page.getByLabel("New password").fill(newPassword);
    await page.getByLabel("Confirm it").fill(newPassword);
    await page.getByRole("button", { name: "Save and sign in" }).click();
    await expect(page).toHaveURL(/\/home$/);

    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(user.email);
    await page.getByLabel(/^password$/i).fill(user.password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByRole("alert").filter({ hasText: /email and password don't match/i })).toBeVisible();
    await expect(page.getByLabel(/^email$/i)).toHaveValue(user.email);
    await expect(page.getByLabel(/^password$/i)).toHaveValue(user.password);
    await page.getByLabel(/^password$/i).fill(newPassword);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/home$/);

    const reusedContext = await browser.newContext({ baseURL: process.env.E2E_BASE_URL });
    try {
      const reused = await reusedContext.newPage();
      await openResetLink(reused, firstLink);
      await expect(reused).toHaveURL(/\/login\?message=auth-error/);
      await expect(
        reused.getByRole("alert").filter({ hasText: /invalid, expired, or already used/i })
      ).toBeVisible();
    } finally {
      await reusedContext.close();
    }

    await page.context().clearCookies();
    const expiredLink = await requestReset();
    if (!/^[0-9a-f-]{36}$/i.test(user.id)) throw new Error("Invalid local Auth fixture id");
    await execFileAsync(
      "psql",
      [
        "-h", "127.0.0.1",
        "-p", "54322",
        "-U", "postgres",
        "-d", "postgres",
        "-v", "ON_ERROR_STOP=1",
        "-c",
        `update auth.users set recovery_sent_at=now()-interval '2 hours' where id='${user.id}'; update auth.one_time_tokens set created_at=now()-interval '2 hours' where user_id='${user.id}' and token_type='recovery_token';`,
      ],
      { env: { ...process.env, PGPASSWORD: "postgres" } }
    );
    await openResetLink(page, expiredLink);
    await expect(page).toHaveURL(/\/login\?message=auth-error/);
    await expect(
      page.getByRole("alert").filter({ hasText: /invalid, expired, or already used/i })
    ).toBeVisible();
  } finally {
    await user.client.auth.admin.deleteUser(user.id);
  }
});

test("account deletion drains more than one storage page and rejects stale writes", async ({ request }) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Destructive fixtures require the local sandbox");
  test.setTimeout(120000);
  const user = await fixture();
  try {
    const { default: sharp } = await import("sharp");
    const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: "blue" } }).webp().toBuffer();
    for (let start = 0; start < 105; start += 10) {
      await Promise.all(Array.from({ length: Math.min(10, 105 - start) }, async (_, offset) => {
        const upload = await user.client.storage.from("car-images").upload(`${user.id}/nested/photos/${start + offset}.webp`, bytes, { contentType: "image/webp" });
        if (upload.error) throw upload.error;
      }));
    }
    const member = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const signedIn = await member.auth.signInWithPassword({ email: user.email, password: user.password }); if (signedIn.error) throw signedIn.error;
    const queued = await member.rpc("request_account_deletion"); if (queued.error) throw queued.error;
    const stale = await member.from("profiles").update({ display_name: "should fail" }).eq("id", user.id);
    expect(stale.error?.code).toBe("42501");
    await expect.poll(async () => {
      const run = await request.post("/api/jobs/account-deletions", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
      expect(run.status()).toBe(200);
      return (await user.client.auth.admin.getUserById(user.id)).data.user === null;
    }, { timeout: 60000 }).toBe(true);
    const remaining = await user.client.storage.from("car-images").list(`${user.id}/nested/photos`, { limit: 1000 });
    expect(remaining.error).toBeNull(); expect(remaining.data).toHaveLength(0);
    const account = await user.client.auth.admin.getUserById(user.id); expect(account.data.user).toBeNull();
  } finally { await user.client.auth.admin.deleteUser(user.id); }
});

test("page CSP uses fresh nonces and blocks untrusted inline scripts", async ({ page }) => {
  // Inject into parsed HTML: CDP evaluate itself is privileged and is not an XSS simulation.
  await page.route("**/login", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace("</head>", "<script>window.__drvnUntrustedScript = true</script></head>");
    await route.fulfill({ response, body });
  });
  const first = await page.goto("/login");
  const policy = first?.headers()["content-security-policy"] || "";
  const scriptPolicy = policy.split(";").find((part) => part.trim().startsWith("script-src")) || "";
  expect(scriptPolicy).toContain("'nonce-");
  expect(scriptPolicy).not.toContain("'unsafe-inline'");
  expect(scriptPolicy).not.toContain("'unsafe-eval'");
  const firstNonce = await page.locator("script").first().evaluate((script) => (script as HTMLScriptElement).nonce);
  expect(firstNonce).toBeTruthy();
  expect(scriptPolicy).toContain(`'nonce-${firstNonce}'`);
  expect(await page.evaluate(() => "__drvnUntrustedScript" in window)).toBe(false);
  const second = await page.reload();
  expect(second?.headers()["content-security-policy"]).not.toBe(policy);
  await expect(page.getByRole("button", { name: /log in|sign in/i })).toBeVisible();
});

test("login keeps early input safe while its client code is loading", async ({ page }) => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/_next/static/**/*.js", async (route) => {
    await ready;
    await route.continue();
  });
  try {
    await page.goto("/login", { waitUntil: "commit" });
    const email = page.getByLabel(/^email$/i);
    const password = page.getByLabel(/^password$/i);
    await expect(email).toBeDisabled();
    await expect(password).toBeDisabled();
    release();
    await expect(email).toBeEnabled();
    await email.fill("early-input@drvn.test");
    await password.fill("Retain-this-input-123!");
    await expect(email).toHaveValue("early-input@drvn.test");
    await expect(password).toHaveValue("Retain-this-input-123!");
    await expect(page.getByRole("button", { name: /sign in/i })).toBeEnabled();
  } finally {
    release();
  }
});

// The search box is the opposite case to the forms above: it is never
// disabled, because the plain GET search has to work while JavaScript is slow
// or missing. So what is typed early must survive hydration instead.
test("the bar's search keeps text typed while its client code is loading", async ({ page }) => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/_next/static/**/*.js", async (route) => {
    await ready;
    await route.continue();
  });
  try {
    // On the Marketplace, where the bar's field reads the address to show
    // the current search: the case with the most to lose at hydration.
    await page.goto("/marketplace", { waitUntil: "commit" });
    // The bar's field, by its role: the page has its own phone field with
    // the same placeholder, drawn only at 900px and down.
    const search = page.getByRole("combobox", { name: "Search parts" });
    await expect(search).toHaveCount(1);
    await expect(search).toBeEnabled();
    await search.click();
    await search.pressSequentially("early search");
    await expect(search).toHaveValue("early search");

    // Suggestions are fetched only by the hydrated field, so this request is
    // the proof that React took over — and that it took the typed text with it.
    const suggested = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === "/api/search/suggest" && url.searchParams.get("q") === "early search";
    });
    release();
    expect((await suggested).ok()).toBe(true);
    await expect(search).toHaveValue("early search");

    // Still an ordinary field afterwards: more typing appends, Enter searches.
    await search.pressSequentially(" text");
    await expect(search).toHaveValue("early search text");
    await search.press("Enter");
    await page.waitForURL((url) => url.pathname === "/marketplace" && url.searchParams.get("q") === "early search text");
    // The bar is the Marketplace's search: it shows the words it searched.
    await expect(search).toHaveValue("early search text");
  } finally {
    release();
  }
});

test("the bar's search submits as a plain GET form before its client code loads", async ({ page }) => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/_next/static/**/*.js", async (route) => {
    await ready;
    await route.continue();
  });
  try {
    // From a page that is not the Marketplace: every search field opens it.
    await page.goto("/protection", { waitUntil: "commit" });
    const search = page.getByPlaceholder("Search parts");
    // The bar arrives in the page's stream and is put in place by an inline
    // script, with no downloaded code. Until that has run there are two
    // copies in the document (one hidden) or none; wait for the one.
    await expect(search).toHaveCount(1);
    await search.click();
    await search.pressSequentially("no script yet");
    await search.press("Enter");
    await page.waitForURL(
      (url) => url.pathname === "/marketplace" && url.searchParams.get("q") === "no script yet",
      { waitUntil: "commit" },
    );
  } finally {
    release();
  }
});

test("account settings keep early input safe while their client code is loading", async ({ page }) => {
  const user = await fixture();
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  try {
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(user.email);
    await page.getByLabel(/^password$/i).fill(user.password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await page.waitForURL(/\/home/);

    await page.route("**/_next/static/**/*.js", async (route) => {
      await ready;
      await route.continue();
    });
    await page.goto("/settings/account", { waitUntil: "commit" });
    const email = page.getByLabel(/^sign-in email$/i);
    const current = page.getByLabel(/^current password$/i);
    await expect(email).toBeDisabled();
    await expect(current).toBeDisabled();
    release();
    await expect(email).toBeEnabled();
    await email.fill("early-settings-input@drvn.test");
    await current.fill("Retain-this-input-123!");
    await expect(email).toHaveValue("early-settings-input@drvn.test");
    await expect(current).toHaveValue("Retain-this-input-123!");
    await expect(page.getByRole("button", { name: /update email/i })).toBeEnabled();
  } finally {
    release();
    const removed = await user.client.auth.admin.deleteUser(user.id); if (removed.error) throw removed.error;
  }
});

test("an ended session sends a member's action to sign in, back to the same page", async ({ page }) => {
  const user = await fixture();
  try {
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(user.email);
    await page.getByLabel(/^password$/i).fill(user.password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await page.waitForURL(/\/home/);

    // A form action (useActionState). The proxy refuses the signed-out call
    // before the action runs; it used to answer with a 307 that fetch
    // followed, so the save failed in place instead of asking for a sign-in.
    await page.goto("/profile");
    await page.getByRole("button", { name: /Edit profile/ }).click();
    const details = page.getByRole("dialog", { name: "Profile details" });
    // Display name is required; this fixture has none, and the browser would
    // refuse the submit before any request went out.
    await details.getByLabel("Display name").fill("Ended session");
    await page.context().clearCookies({ name: /^sb-/ });
    await details.getByRole("button", { name: /Save profile/ }).click();
    await page.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("next") === "/profile");

    // A click handler running its action in a transition.
    await page.getByLabel(/^email$/i).fill(user.email);
    await page.getByLabel(/^password$/i).fill(user.password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await page.waitForURL((url) => url.pathname === "/profile");
    await page.goto("/settings/cards");
    const addCard = page.getByRole("button", { name: /add a card/i });
    await expect(addCard).toBeVisible();
    await page.context().clearCookies({ name: /^sb-/ });
    await addCard.click();
    await page.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("next") === "/settings/cards");
  } finally {
    const removed = await user.client.auth.admin.deleteUser(user.id); if (removed.error) throw removed.error;
  }
});

test("N715: a signed-out visitor gets the ordinary 404 for the console, from the proxy", async ({ page }) => {
  for (const path of ["/admin", "/admin/payments"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page).toHaveURL(new RegExp(`${path.replace("/", "\\/")}$`));
    await expect(page).toHaveTitle("Not found - DRVN");
    await expect(page.getByText("Nothing at this address.")).toBeVisible();
  }
});
