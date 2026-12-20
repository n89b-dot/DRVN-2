import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const monitoring = vi.hoisted(() => ({ reportError: vi.fn() }));
vi.mock("@/lib/monitoring", () => monitoring);
const alerts = vi.hoisted(() => ({ sendAdminAlert: vi.fn(async () => {}) }));
vi.mock("@/lib/admin/alerts", () => alerts);

const { ORDER_EMAIL_GAP_MS, ORDER_EMAIL_SEND_TIMEOUT_MS, processOrderEmails } = await import("./order-emails");
const { MAX_CART_ITEMS } = await import("@/lib/cart");

const ORDER = "a1b2c3d4-0000-4000-8000-000000000001";
type Row = { id: string; attempt: number; recipient_id: string; order_id: string; kind: string; email: string; guest: boolean; buyer: boolean; notification_prefs: unknown };
const row = (over: Partial<Row> = {}): Row => ({ id: "row-1", attempt: 1, recipient_id: "u1", order_id: ORDER, kind: "order_shipped", email: "a@example.test", guest: false, buyer: true, notification_prefs: {}, ...over });
/** What complete_order_email answers (20261111090000): the row's new status, or 'held'. `fifth`: the retry was the fifth attempt. */
const answers = (outcome: unknown, fifth: boolean) => (outcome === "retry" ? (fifth ? "failed" : "pending") : outcome === "rejected" ? "skipped" : outcome === "provider" ? "held" : outcome === "rate_limited" ? "limited" : outcome);

/** `fail`: tables whose read answers an error. `limits`: the row cap each table was read with. */
function fakeAdmin(rows: Row[], order: Record<string, unknown> = {}, fail: string[] = []) {
  const completed: Record<string, unknown>[] = [];
  const limits: Record<string, number> = {};
  const queue = [...rows];
  const admin = {
    completed,
    queue,
    limits,
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === "claim_order_emails") return { data: queue.splice(0, Number(args.p_limit)), error: null };
      if (name === "complete_order_email") { completed.push(args); return { data: answers(args.p_outcome, Number(args.p_attempt) >= 5), error: null }; }
      if (name === "skip_order_emails_email_off") return { data: 3, error: null };
      throw new Error(`unexpected ${name}`);
    }),
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "order"]) builder[m] = () => builder;
      builder.limit = (n: number) => { limits[table] = n; return builder; };
      const failed = { data: null, error: { code: "57014", message: "statement timeout" } };
      builder.maybeSingle = async () =>
        fail.includes(table)
          ? failed
          : table === "payout_setup_reminders"
          ? { data: { sale_count: 3 }, error: null }
          : table === "transfer_intents"
          ? { data: { available_at: "2026-12-18T12:00:00Z" }, error: null }
          : table === "seller_fulfillment_profiles"
          ? { data: { default_handling_days: 5 }, error: null }
          : { data: { id: ORDER, seller_id: "s1", total_cents: 1000, refunded_cents: 0, currency: "EUR", dispatch_by: null, available_by: null, is_collection: false, shipping_cents: 0, carrier: "UPS", tracking_number: "1Z", cancel_reason: null, dispute_reason: null, ...order }, error: null };
      builder.then = (resolve: (v: unknown) => unknown) => resolve(fail.includes(table) ? failed : { data: table === "order_items" ? [{ title: "Turbo", price_cents: 1000, quantity: 1 }] : [], error: null });
      return builder;
    },
  };
  return admin;
}

afterEach(() => { vi.useRealTimers(); alerts.sendAdminAlert.mockClear(); monitoring.reportError.mockClear(); });

describe("the order email drain (OS-W41, report five #116)", () => {
  it("with no provider, skips everything waiting as email_off and sends nothing", async () => {
    const admin = fakeAdmin([row()]);
    const tally = await processOrderEmails(admin as never, { transport: null, origin: "https://d.example", gapMs: 0 });
    expect(tally.skipped).toBe(3);
    expect(admin.rpc).not.toHaveBeenCalledWith("claim_order_emails", expect.anything());
  });

  it("sends with the row's idempotency key and records the provider id", async () => {
    const send = vi.fn(async () => ({ status: "sent" as const, providerId: "re_1" }));
    const admin = fakeAdmin([row()]);
    const tally = await processOrderEmails(admin as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(tally.sent).toBe(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "a@example.test", idempotencyKey: "order-email/row-1" }));
    expect(admin.completed[0]).toMatchObject({ p_outcome: "sent", p_provider_message_id: "re_1" });
  });

  it("respects a mute for dispatch emails but never for a receipt, a refund or a payout notice", async () => {
    const send = vi.fn(async () => ({ status: "sent" as const, providerId: null }));
    const muted = { order_updates: false, offers_sales: false };
    const admin = fakeAdmin([row({ id: "r1", kind: "order_shipped", notification_prefs: muted }), row({ id: "r2", kind: "order_paid", notification_prefs: muted }), row({ id: "r3", kind: "order_refunded", notification_prefs: muted }), row({ id: "r4", kind: "payout_setup_reminder", notification_prefs: muted })], { refunded_cents: 1000 });
    await processOrderEmails(admin as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(admin.completed.find((c) => c.p_id === "r1")).toMatchObject({ p_outcome: "skipped", p_reason: "muted" });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("claims one row at a time, at most a batch a pass, and leaves the rest unclaimed when time runs out (OS-W41)", async () => {
    const send = vi.fn(async () => ({ status: "sent" as const, providerId: null }));
    const many = fakeAdmin(Array.from({ length: 5 }, (_, i) => row({ id: `r${i}` })));
    const tally = await processOrderEmails(many as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0, batch: 3 });
    expect(tally.claimed).toBe(3);
    expect(many.queue).toHaveLength(2);
    for (const call of many.rpc.mock.calls.filter(([name]) => name === "claim_order_emails")) expect(call[1]).toEqual({ p_limit: 1 });

    vi.useFakeTimers();
    const slow = { name: "t", send: vi.fn(() => new Promise<never>(() => {})) };
    const late = fakeAdmin(Array.from({ length: 4 }, (_, i) => row({ id: `s${i}` })));
    const pending = processOrderEmails(late as never, { transport: slow, origin: "https://d.example", gapMs: 0, deadline: Date.now() + 5_000 });
    await vi.advanceTimersByTimeAsync(ORDER_EMAIL_SEND_TIMEOUT_MS + 1);
    expect((await pending).claimed).toBe(1);
    expect(late.queue).toHaveLength(3);
  });

  it("prices in the order's currency and counts every sale a payout reminder covers (OS-W41)", async () => {
    const send = vi.fn<(message: { subject: string; text: string }) => Promise<{ status: "sent"; providerId: null }>>(async () => ({ status: "sent", providerId: null }));
    const admin = fakeAdmin([row({ id: "p1", kind: "order_paid" }), row({ id: "p2", kind: "payout_setup_reminder" })]);
    await processOrderEmails(admin as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send.mock.calls[0][0].text).toContain("€10");
    expect(send.mock.calls[1][0].subject).toBe("Set up payouts to be paid for your 3 sales");
    expect(send.mock.calls[1][0].text).toContain("and 2 other sales");
  });

  it("an order that cannot be read is retried as never handed to the provider, and nothing is sent (Codex final review, 20261111150000)", async () => {
    const send = vi.fn(async () => ({ status: "sent" as const, providerId: "re_1" }));
    const admin = fakeAdmin([row()]);
    const from = admin.from;
    admin.from = (table: string) => {
      const builder = from(table);
      if (table === "orders") builder.maybeSingle = async () => ({ data: null, error: null });
      return builder;
    };
    const tally = await processOrderEmails(admin as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send).not.toHaveBeenCalled();
    expect(tally.retrying).toBe(1);
    expect(admin.completed[0]).toMatchObject({ p_outcome: "retry", p_error: "order unreadable", p_reason: "not_sent" });
  });

  it("a transport that hangs is given up after its timeout and retried later; one that throws is retried", async () => {
    vi.useFakeTimers();
    const hang = { name: "t", send: vi.fn(() => new Promise<never>(() => {})) };
    const admin = fakeAdmin([row()]);
    const pending = processOrderEmails(admin as never, { transport: hang, origin: "https://d.example", gapMs: 0, deadline: Date.now() + 60_000 });
    await vi.advanceTimersByTimeAsync(ORDER_EMAIL_SEND_TIMEOUT_MS + 1);
    const tally = await pending;
    expect(tally.retrying).toBe(1);
    expect(admin.completed[0]).toMatchObject({ p_outcome: "retry", p_error: "send timed out or threw" });
    vi.useRealTimers();
    const throws = { name: "t", send: vi.fn(async () => { throw new Error("provider down"); }) };
    const second = fakeAdmin([row()]);
    expect((await processOrderEmails(second as never, { transport: throws, origin: "https://d.example", gapMs: 0 })).retrying).toBe(1);
  });

  it("N1063: a fault with our own provider account stops the pass, keeps the row uncounted, and alerts once an hour (work review #147)", async () => {
    const send = vi.fn(async () => ({ status: "retry" as const, reason: "resend: 401 missing_api_key", provider: true as const }));
    const admin = fakeAdmin([row({ id: "h1" }), row({ id: "h2" }), row({ id: "h3" })]);
    const tally = await processOrderEmails(admin as never, { transport: { name: "resend", send }, origin: "https://d.example", gapMs: 0 });
    // One row tried, and put back as held; the others never claimed, so no attempt of theirs is spent.
    expect(send).toHaveBeenCalledTimes(1);
    expect(admin.completed).toEqual([expect.objectContaining({ p_id: "h1", p_outcome: "provider", p_error: "resend: 401 missing_api_key" })]);
    expect(admin.queue).toHaveLength(2);
    expect(tally).toMatchObject({ claimed: 1, sent: 0, held: 1, retrying: 1, failed: 0 });
    expect(alerts.sendAdminAlert).toHaveBeenCalledTimes(1);
    expect(alerts.sendAdminAlert).toHaveBeenCalledWith(expect.objectContaining({ kind: "order_email_provider", dedupKey: expect.stringMatching(/^order-email-provider:\d{4}-\d{2}-\d{2}T\d{2}$/) }));
    // The alert names the provider's status and code, never an address.
    expect(JSON.stringify(alerts.sendAdminAlert.mock.calls)).not.toContain("a@example.test");
  });

  it("N1063: an email that will never be sent is said once, with its order: a fifth failed attempt, and a message the provider refuses", async () => {
    const down = vi.fn(async () => ({ status: "retry" as const, reason: "resend: 503" }));
    const failing = fakeAdmin([row({ id: "f1", attempt: 5 })]);
    expect(await processOrderEmails(failing as never, { transport: { name: "t", send: down }, origin: "https://d.example", gapMs: 0 })).toMatchObject({ failed: 1, retrying: 0 });
    expect(alerts.sendAdminAlert).toHaveBeenCalledWith(expect.objectContaining({ kind: "order_email_failed", orderId: ORDER, dedupKey: "order-email-failed:f1", title: expect.stringContaining("five attempts") }));

    alerts.sendAdminAlert.mockClear();
    const refuses = vi.fn(async () => ({ status: "rejected" as const, reason: "resend: 422 validation_error" }));
    const refused = fakeAdmin([row({ id: "f2" })]);
    expect(await processOrderEmails(refused as never, { transport: { name: "t", send: refuses }, origin: "https://d.example", gapMs: 0 })).toMatchObject({ skipped: 1, failed: 0 });
    expect(alerts.sendAdminAlert).toHaveBeenCalledWith(expect.objectContaining({ kind: "order_email_failed", orderId: ORDER, dedupKey: "order-email-failed:f2", title: expect.stringContaining("refused") }));

    // An ordinary retry, or a mute, raises nothing.
    alerts.sendAdminAlert.mockClear();
    const retrying = fakeAdmin([row({ id: "f3", attempt: 2 }), row({ id: "f4", notification_prefs: { order_updates: false } })]);
    await processOrderEmails(retrying as never, { transport: { name: "t", send: down }, origin: "https://d.example", gapMs: 0 });
    expect(alerts.sendAdminAlert).not.toHaveBeenCalled();
  });

  it("N1063: the time sets the batch: a pass sends everything waiting, not ten", async () => {
    const send = vi.fn(async () => ({ status: "sent" as const, providerId: null }));
    const admin = fakeAdmin(Array.from({ length: 64 }, (_, i) => row({ id: `b${i}` })));
    const tally = await processOrderEmails(admin as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(tally).toMatchObject({ claimed: 64, sent: 64 });
    expect(admin.queue).toHaveLength(0);
    // And a pass with no time left sends nothing and claims nothing.
    const late = fakeAdmin([row()]);
    expect((await processOrderEmails(late as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0, deadline: Date.now() - 1 })).claimed).toBe(0);
    expect(late.queue).toHaveLength(1);
  });

  it("a receipt is read whole: every part an order can hold, and an unread parts list retries rather than sending short (review of #346)", async () => {
    const send = vi.fn<(message: { subject: string; text: string }) => Promise<{ status: "sent"; providerId: null }>>(async () => ({ status: "sent", providerId: null }));
    const whole = fakeAdmin([row({ id: "p1", kind: "order_paid" })]);
    await processOrderEmails(whole as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(whole.limits.order_items).toBe(MAX_CART_ITEMS);
    expect(send).toHaveBeenCalledTimes(1);

    send.mockClear();
    const unread = fakeAdmin([row({ id: "p2", kind: "order_paid" })], {}, ["order_items"]);
    const tally = await processOrderEmails(unread as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send).not.toHaveBeenCalled();
    expect(unread.completed[0]).toMatchObject({ p_id: "p2", p_outcome: "retry", p_error: "order unreadable" });
    expect(tally.sent).toBe(0);
  });

  it("a sale names the seller's handling time, the default when they have none, and no time when it couldn't be read (review of #346)", async () => {
    const send = vi.fn<(message: { subject: string; text: string }) => Promise<{ status: "sent"; providerId: null }>>(async () => ({ status: "sent", providerId: null }));
    await processOrderEmails(fakeAdmin([row({ id: "h1", kind: "order_sold", buyer: false })]) as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send.mock.calls[0][0].text).toContain("Dispatch it within five business days, and add the tracking on the order.");

    send.mockClear();
    await processOrderEmails(fakeAdmin([row({ id: "h2", kind: "order_sold", buyer: false })], {}, ["seller_fulfillment_profiles"]) as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send.mock.calls[0][0].text).toContain("Dispatch it, and add the tracking on the order.");
    expect(send.mock.calls[0][0].text).not.toMatch(/within \w+ business/);
  });

  it("N1063: the facts behind the words come from the order: who the email is to, a lost card dispute, DRVN's own cancel reason", async () => {
    const send = vi.fn<(message: { subject: string; text: string }) => Promise<{ status: "sent"; providerId: null }>>(async () => ({ status: "sent", providerId: null }));
    const lost = fakeAdmin([row({ id: "c1", kind: "order_refunded", buyer: true }), row({ id: "c2", kind: "order_refunded", buyer: false })], { cancel_reason: "Card dispute lost (dp_123)", refund_cause: "card_dispute_lost" });
    await processOrderEmails(lost as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send.mock.calls[0][0].text).toContain("DRVN is not sending a separate refund");
    expect(send.mock.calls[1][0].text).toContain("took the payment back");
    for (const [message] of send.mock.calls) expect(message.text).not.toContain("refund was issued");

    send.mockClear();
    const cancelled = fakeAdmin([row({ id: "c3", kind: "order_cancelled" }), row({ id: "c4", kind: "order_partially_refunded" })], { cancel_reason: "checkout not completed in time", refunded_cents: 250 });
    await processOrderEmails(cancelled as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send.mock.calls[0][0].text).toContain("because checkout wasn't completed in time");
    expect(send.mock.calls[1][0].text).toContain("€2.50 of €10 has been refunded so far");

    // A person's reason never reaches the email.
    send.mockClear();
    const personal = fakeAdmin([row({ id: "c5", kind: "order_cancelled" })], { cancel_reason: "Sold it elsewhere, call me on 07123 456789" });
    await processOrderEmails(personal as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send.mock.calls[0][0].text).not.toMatch(/07123|elsewhere/);
  });

  it("review finding 4: only the cause DRVN recorded picks a refund's words, never a reason someone typed", async () => {
    const send = vi.fn<(message: { subject: string; text: string }) => Promise<{ status: "sent"; providerId: null }>>(async () => ({ status: "sent", providerId: null }));
    // A seller cancelled with words that look like the bank's, and like the payout deadline's.
    for (const cancel_reason of ["Card dispute lost (dp_1)", "Order cancelled because the seller's payouts weren't set up within 14 days of the sale."]) {
      send.mockClear();
      const typed = fakeAdmin([row({ id: "t1", kind: "order_refunded", buyer: true }), row({ id: "t2", kind: "order_refunded", buyer: false })], { cancel_reason, refund_cause: "seller_cancel", refunded_cents: 1000 });
      await processOrderEmails(typed as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
      expect(send).toHaveBeenCalledTimes(2);
      for (const [message] of send.mock.calls) {
        expect(message.text).toContain("A refund was issued");
        expect(message.text).not.toMatch(/card dispute|bank decided|payouts weren't set up/i);
      }
    }
    // The real causes, with nothing in the text, still get their own words.
    send.mockClear();
    const deadline = fakeAdmin([row({ id: "t3", kind: "order_refunded", buyer: true })], { cancel_reason: null, refund_cause: "payout_deadline", refunded_cents: 1000 });
    await processOrderEmails(deadline as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].text).toContain("payouts weren't set up within 14 days");
    // Review finding 3: a payment that arrived after checkout ended, returned.
    send.mockClear();
    const late = fakeAdmin([row({ id: "t4", kind: "order_refunded", buyer: true })], { cancel_reason: null, refund_cause: "late_capture", refunded_cents: 1000 });
    await processOrderEmails(late as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].subject).toMatch(/^Your payment for order .+ was refunded$/);
    expect(send.mock.calls[0][0].text).toContain("arrived after checkout ended");
  });

  /**
   * One outbox row kept between passes, changed only as claim_order_emails
   * and complete_order_email change it: an attempt is counted at the claim,
   * a retry waits for the next pass, and a retry on the fifth is the last.
   */
  function outbox(over: Partial<Row>, order: Record<string, unknown>) {
    const kept = { status: "pending", attempts: 0 };
    const fail: string[] = [];
    const send = vi.fn<(message: { subject: string; text: string; idempotencyKey: string }) => Promise<{ status: "sent"; providerId: null }>>(async () => ({ status: "sent", providerId: null }));
    const pass = async () => {
      const admin = fakeAdmin([], order, fail);
      let due = kept.status === "pending";
      admin.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
        if (name === "claim_order_emails") {
          if (!due) return { data: [], error: null };
          due = false;
          Object.assign(kept, { status: "sending", attempts: kept.attempts + 1 });
          return { data: [row({ ...over, id: "kept", attempt: kept.attempts })], error: null };
        }
        if (kept.status !== "sending" || args.p_attempt !== kept.attempts) return { data: "stale", error: null };
        if (args.p_outcome === "retry") expect(args.p_reason).toBe("not_sent");
        kept.status = String(answers(args.p_outcome, kept.attempts >= 5));
        return { data: kept.status, error: null };
      });
      return processOrderEmails(admin as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    };
    return { kept, order, fail, send, pass };
  }
  const REVERSED = [
    ["late_capture", /^Your payment for order .+ was refunded$/],
    ["payout_deadline", /^Order .+ was refunded$/],
    ["seller_cancel", /^Order .+ was refunded$/],
    ["return", /^Order .+ was refunded$/],
  ] as const;

  it.each(REVERSED)("a refund the provider took back (%s) waits, and is announced once the replacement is paid", async (refund_cause, subject) => {
    const one = outbox({ kind: "order_refunded" }, { refund_cause, refunded_cents: 0 });
    // Waiting for the money is not email failing.
    expect(await one.pass()).toMatchObject({ claimed: 1, waiting: 1, sent: 0, retrying: 0, failed: 0, errors: 0 });
    one.order.refunded_cents = 999;
    expect(await one.pass()).toMatchObject({ claimed: 1, waiting: 1, sent: 0 });
    expect(one.send).not.toHaveBeenCalled();

    one.order.refunded_cents = 1000;
    expect(await one.pass()).toMatchObject({ claimed: 1, waiting: 0, sent: 1 });
    expect(one.kept).toEqual({ status: "sent", attempts: 3 });
    expect(await one.pass()).toMatchObject({ claimed: 0 });
    expect(one.send).toHaveBeenCalledTimes(1);
    expect(one.send.mock.calls[0][0]).toMatchObject({ subject: expect.stringMatching(subject), idempotencyKey: "order-email/kept" });
    expect(alerts.sendAdminAlert).not.toHaveBeenCalled();
  });

  it("the bank's decision on a card dispute is announced whatever DRVN has refunded", async () => {
    const one = outbox({ kind: "order_refunded" }, { refund_cause: "card_dispute_lost", refunded_cents: 0 });
    expect(await one.pass()).toMatchObject({ sent: 1, waiting: 0 });
  });

  it.each([
    ["buyer", true],
    ["seller", false],
  ])("a refund still incomplete at the fifth try sends nothing and tells an operator the %s wasn't told", async (who, buyer) => {
    const one = outbox({ kind: "order_refunded", buyer }, { refund_cause: "payout_deadline", refunded_cents: 999 });
    for (let attempt = 1; attempt <= 4; attempt++) expect(await one.pass()).toMatchObject({ waiting: 1, failed: 0 });
    expect(alerts.sendAdminAlert).not.toHaveBeenCalled();
    expect(await one.pass()).toMatchObject({ waiting: 0, failed: 1 });
    expect(one.send).not.toHaveBeenCalled();
    expect(alerts.sendAdminAlert).toHaveBeenCalledTimes(1);
    expect(alerts.sendAdminAlert).toHaveBeenCalledWith(expect.objectContaining({
      kind: "order_email_failed", orderId: ORDER, dedupKey: "order-email-failed:kept",
      title: `A ${who} wasn't told about a refund that isn't complete`, detail: expect.stringContaining("has not been fully returned"),
    }));
  });

  it.each(["orders", "order_items"])("third review finding 9: held four times, then %s can't be read on the fifth: an operator is told", async (table) => {
    const one = outbox({ kind: "order_refunded" }, { refund_cause: "late_capture", refunded_cents: 0 });
    for (let attempt = 1; attempt <= 4; attempt++) await one.pass();
    one.fail.push(table);
    expect(await one.pass()).toMatchObject({ failed: 1, retrying: 0 });
    expect(one.kept).toEqual({ status: "failed", attempts: 5 });
    expect(alerts.sendAdminAlert).toHaveBeenCalledTimes(1);
    expect(alerts.sendAdminAlert).toHaveBeenCalledWith(expect.objectContaining({
      kind: "order_email_failed", orderId: ORDER, dedupKey: "order-email-failed:kept", detail: expect.stringContaining("the order could not be read"),
    }));
  });

  it("second review finding 11: the balance is read after the wait between two emails, not before it", async () => {
    vi.useFakeTimers();
    const send = vi.fn(async () => ({ status: "sent" as const, providerId: null }));
    const order: Record<string, unknown> = { refund_cause: "late_capture", refunded_cents: 1000 };
    const admin = fakeAdmin([row({ id: "g1" }), row({ id: "g2", kind: "order_refunded" })]);
    const from = admin.from;
    admin.from = (table: string) => {
      const builder = from(table);
      if (table === "orders") builder.maybeSingle = async () => ({ data: { id: ORDER, seller_id: "s1", total_cents: 1000, currency: "USD", ...order }, error: null });
      return builder;
    };
    const pending = processOrderEmails(admin as never, { transport: { name: "t", send }, origin: "https://d.example", deadline: Date.now() + 60_000 });
    await vi.advanceTimersByTimeAsync(ORDER_EMAIL_GAP_MS / 2);
    // The provider takes the refund back while the second email waits its turn.
    order.refunded_cents = 0;
    await vi.advanceTimersByTimeAsync(ORDER_EMAIL_GAP_MS);
    expect(await pending).toMatchObject({ sent: 1, waiting: 1 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("review finding 4: a card dispute is the one the bank opened (stripe_dispute_id), not a reason that starts like one", async () => {
    const send = vi.fn<(message: { subject: string; text: string }) => Promise<{ status: "sent"; providerId: null }>>(async () => ({ status: "sent", providerId: null }));
    const typed = fakeAdmin([row({ id: "d1", kind: "dispute_resolved", buyer: true })], { dispute_reason: "Card dispute via Stripe — dp_fake", stripe_dispute_id: null });
    await processOrderEmails(typed as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send.mock.calls[0][0].text).not.toMatch(/card dispute/i);
    send.mockClear();
    const real = fakeAdmin([row({ id: "d2", kind: "dispute_resolved", buyer: true })], { stripe_dispute_id: "dp_real" });
    await processOrderEmails(real as never, { transport: { name: "t", send }, origin: "https://d.example", gapMs: 0 });
    expect(send.mock.calls[0][0].text).toMatch(/card dispute/i);
  });

  it("N1063: a rate limit is not a strike: the pass stops, the row goes back uncounted with the provider's wait, and nobody is alerted (review of #204)", async () => {
    const send = vi.fn(async () => ({ status: "retry" as const, reason: "resend: 429 rate_limit_exceeded", rateLimited: true as const, retryAfterSeconds: 7 }));
    // The row tried is on its fifth attempt: an ordinary retry would fail it for good.
    const admin = fakeAdmin([row({ id: "l1", attempt: 5 }), row({ id: "l2" }), row({ id: "l3" })]);
    const tally = await processOrderEmails(admin as never, { transport: { name: "resend", send }, origin: "https://d.example", gapMs: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(admin.completed).toEqual([expect.objectContaining({ p_id: "l1", p_attempt: 5, p_outcome: "rate_limited", p_retry_after: 7, p_error: "resend: 429 rate_limit_exceeded" })]);
    // The others were never claimed, so no attempt of theirs is spent either.
    expect(admin.queue).toHaveLength(2);
    // Not failing, not retrying, not held: the family does not read as broken for a rate limit.
    expect(tally).toMatchObject({ claimed: 1, sent: 0, limited: 1, retrying: 0, failed: 0, held: 0 });
    expect(alerts.sendAdminAlert).not.toHaveBeenCalled();
    // One line to monitoring, and not another for the next pass that is limited straight after.
    const lines = () => monitoring.reportError.mock.calls.filter(([message]) => String(message).includes("rate-limited"));
    expect(lines()).toHaveLength(1);
    const again = fakeAdmin([row({ id: "l4" })]);
    await processOrderEmails(again as never, { transport: { name: "resend", send }, origin: "https://d.example", gapMs: 0 });
    expect(again.completed).toEqual([expect.objectContaining({ p_id: "l4", p_outcome: "rate_limited" })]);
    expect(lines()).toHaveLength(1);
    // A limit with no wait named leaves the wait to the database's default.
    const bare = fakeAdmin([row({ id: "l5" })]);
    await processOrderEmails(bare as never, { transport: { name: "resend", send: vi.fn(async () => ({ status: "retry" as const, reason: "resend: 429", rateLimited: true as const })) }, origin: "https://d.example", gapMs: 0 });
    expect(bare.completed[0]).not.toHaveProperty("p_retry_after");
  });

  it("N1063: sends are spaced, so an ordinary burst stays under the provider's rate limit (review of #204)", async () => {
    vi.useFakeTimers();
    const starts: number[] = [];
    const send = vi.fn(async () => { starts.push(Date.now()); return { status: "sent" as const, providerId: null }; });
    const admin = fakeAdmin(Array.from({ length: 4 }, (_, i) => row({ id: `g${i}` })));
    const began = Date.now();
    const pending = processOrderEmails(admin as never, { transport: { name: "t", send }, origin: "https://d.example", deadline: Date.now() + 60_000 });
    await vi.advanceTimersByTimeAsync(ORDER_EMAIL_GAP_MS * 4);
    expect((await pending).sent).toBe(4);
    // The first send does not wait; each one after starts a full gap after the one before.
    expect(starts.map((at) => at - began)).toEqual([0, ORDER_EMAIL_GAP_MS, ORDER_EMAIL_GAP_MS * 2, ORDER_EMAIL_GAP_MS * 3]);
    // A send that itself took longer than the gap is not made to wait again.
    const slowStarts: number[] = [];
    const slow = vi.fn(async () => { slowStarts.push(Date.now()); await new Promise((resolve) => setTimeout(resolve, ORDER_EMAIL_GAP_MS + 200)); return { status: "sent" as const, providerId: null }; });
    const second = fakeAdmin([row({ id: "s0" }), row({ id: "s1" })]);
    const slowPass = processOrderEmails(second as never, { transport: { name: "t", send: slow }, origin: "https://d.example", deadline: Date.now() + 60_000 });
    await vi.advanceTimersByTimeAsync((ORDER_EMAIL_GAP_MS + 200) * 2 + 1);
    await slowPass;
    expect(slowStarts[1] - slowStarts[0]).toBe(ORDER_EMAIL_GAP_MS + 200);
  });

  it("N1063: an email taken as sent on a repeated key is recorded as such, counted, and said once for the pass (review of #204)", async () => {
    const outcomes = [{ status: "sent" as const, providerId: null, repeatedKey: true as const }, { status: "sent" as const, providerId: "re_9" }, { status: "sent" as const, providerId: null, repeatedKey: true as const }];
    const send = vi.fn(async () => outcomes.shift()!);
    const admin = fakeAdmin([row({ id: "k1" }), row({ id: "k2" }), row({ id: "k3" })]);
    const tally = await processOrderEmails(admin as never, { transport: { name: "resend", send }, origin: "https://d.example", gapMs: 0 });
    expect(tally).toMatchObject({ sent: 3, repeatedKey: 2 });
    expect(admin.completed[0]).toMatchObject({ p_id: "k1", p_outcome: "sent", p_error: "resend: taken as sent, the key was already used" });
    // An ordinary acceptance carries no note.
    expect(admin.completed[1]).toMatchObject({ p_id: "k2", p_outcome: "sent", p_provider_message_id: "re_9" });
    expect(admin.completed[1]).not.toHaveProperty("p_error");
    const said = monitoring.reportError.mock.calls.filter(([message]) => String(message).includes("taken as sent"));
    expect(said).toEqual([[expect.any(String), { provider: "resend", count: 2 }]]);
  });
});
