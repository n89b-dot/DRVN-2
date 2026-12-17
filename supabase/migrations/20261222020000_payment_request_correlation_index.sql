-- 20261222020000: staff find an open payment recovery by its checkout's
-- correlation id, however old it is (admin Payments search, Round 9). The
-- lookup reads payment_requests by correlation_id; this index keeps it from
-- reading the whole table. Adds one index. Changes no row.

create index if not exists payment_requests_correlation_id
  on public.payment_requests using btree (correlation_id);
