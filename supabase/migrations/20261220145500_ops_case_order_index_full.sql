-- 20261220145500: an order's ops case opens from the app.
--
-- The app opens or reopens an order's case with an upsert on order_id (the
-- seller's "problem with the return", and a return delivery sent to staff
-- review). PostgREST writes that as ON CONFLICT ("order_id") with no
-- predicate, which a partial unique index can't answer, so the write failed
-- and no case opened. The index becomes a full one: one case per order as
-- before (a report case has no order, and nulls stay distinct), and the
-- dispute trigger's predicated upsert still finds it. Changes no row.

drop index if exists public.ops_cases_order_key;
create unique index ops_cases_order_key on public.ops_cases using btree (order_id);
