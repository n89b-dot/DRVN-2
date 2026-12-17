-- Round 9, finding 7: a seller reads the buyer's delivery details only once
-- the order is paid, from the database and not only on the page. The buyer
-- and staff always can. Rolls back.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  o uuid;
  pay uuid;
  v text;
  denied boolean;
  n int;
  col text;
begin
  insert into auth.users(id, email) values
    (seller, 'delivery-seller@example.test'), (buyer, 'delivery-buyer@example.test');
  -- A checkout the buyer filled in and never paid.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency,
    ship_name, ship_line1, ship_city, ship_postcode, ship_country, ship_phone, accepted_checkout_shipping)
  values (buyer, seller, 'pending', 10000, 1000, 10000, 'USD',
    'Bea Buyer', '10 Main Street', 'Springfield', '12345', 'US', '+15550100',
    '{"name":"Bea Buyer","line1":"10 Main Street"}'::jsonb)
  returning id into o;
  insert into public.payments(order_id, provider, status, amount_cents, currency)
  values (o, 'stripe', 'failed', 10000, 'USD') returning id into pay;

  -- No member reads the delivery columns or their copy straight off the row.
  foreach col in array array['ship_name','ship_line1','ship_line2','ship_city','ship_state','ship_postcode',
                             'ship_country','ship_phone','accepted_checkout_shipping'] loop
    if has_column_privilege('authenticated', 'public.orders', col, 'select')
       or has_column_privilege('anon', 'public.orders', col, 'select') then
      raise exception 'FAIL 1: members can read orders.% directly', col;
    end if;
  end loop;

  -- The seller, before payment: the order, but not who or where.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', seller, 'role', 'authenticated')::text, true);
  if (select status from public.orders where id = o) is distinct from 'pending' then
    raise exception 'FAIL 2: the seller can no longer read their order';
  end if;
  denied := false;
  begin
    select ship_name into v from public.orders where id = o;
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL 3: the seller read the buyer''s name before payment'; end if;
  denied := false;
  begin
    select accepted_checkout_shipping::text into v from public.orders where id = o;
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL 4: the seller read the checkout''s copy before payment'; end if;
  select count(*) into n from public.order_delivery_details(o);
  if n <> 0 then raise exception 'FAIL 5: order_delivery_details gave the seller an unpaid order''s address'; end if;

  -- The buyer always reads their own.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  select d.line1 into v from public.order_delivery_details(o) d;
  if v is distinct from '10 Main Street' then raise exception 'FAIL 6: the buyer cannot read their own address'; end if;

  -- Once paid, the seller reads it to send the part.
  perform set_config('role', 'none', true);
  update public.payments set status = 'succeeded' where id = pay;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', seller, 'role', 'authenticated')::text, true);
  select d.phone into v from public.order_delivery_details(o) d;
  if v is distinct from '+15550100' then raise exception 'FAIL 7: the seller cannot read a paid order''s address'; end if;

  -- Nobody else does, paid or not.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  select count(*) into n from public.order_delivery_details(o);
  if n <> 0 then raise exception 'FAIL 8: a stranger read an order''s address'; end if;
  perform set_config('role', 'none', true);

  if has_function_privilege('anon', 'public.order_delivery_details(uuid)', 'execute') then
    raise exception 'FAIL 9: a signed-out caller can run order_delivery_details';
  end if;
  raise notice 'all order delivery privacy checks passed';
end $$;

rollback;
