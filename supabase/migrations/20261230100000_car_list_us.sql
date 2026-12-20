-- The list of cars, kept to what people in the US have.
--
-- DRVN opens in the US. About half the list was cars never sold there: makes
-- such as Škoda, Vauxhall and BYD, and models such as the Volkswagen Polo and
-- the Toyota Vitz. The picker's "Show every make" ran to 269 makes, and most
-- of the extra ones can have no part listed for them until DRVN opens in
-- other countries.
--
-- Kept: a car sold new in the US, at any time; and a car that was not, but
-- that people in the US do bring in and own (Japanese home-market cars over
-- 25 years old, classic Minis, a Lancia Delta Integrale). Left out: the rest,
-- 1,696 models. The US road safety agency's list of models (vPIC) was read
-- for every make that stays; the models left out that it does list are sold
-- in Canada or Mexico only.
--
-- Adds one column, outside_us, beside hidden. hidden is still the one thing
-- the picker reads. outside_us says why, so the day DRVN opens elsewhere the
-- rows come back with `update … set hidden = false where outside_us`, and
-- the rows hidden for not being a car's name stay out.
--
-- A member in the US who does have one of these cars types it under "My car
-- isn't listed". When the words name the row exactly, the car is saved as
-- that row (src/lib/vehicles/catalog.ts). Staff can also choose such a row
-- for a typed car: resolve_unlisted_car refused every hidden row, and now
-- refuses only the ones that are not a car's name. Nothing else in it changes.
--
-- Deletes nothing. On a new database the list is empty until
-- scripts/import-vehiclesdb.mjs runs; it runs the seed below again after an
-- import, so an import never brings these rows back.

alter table public.catalog_models
  add column outside_us boolean not null default false,
  add constraint catalog_models_outside_us_is_hidden check (hidden or not outside_us);

comment on column public.catalog_models.outside_us is
  'Not sold in the US and not a car people there bring in: hidden while DRVN is US only. A car typed by hand that names the row is still saved as it.';
comment on column public.catalog_models.hidden is
  'The car picker leaves the row out: it is not a name to choose a car by (a motorhome, a body code, a second spelling), or outside_us says it is not a US car.';

create or replace function public.resolve_unlisted_car(p_make text, p_model text, p_decision text, p_reason text, p_list_make text default null, p_list_model text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_actor uuid := (select auth.uid());
  v_make_key text := lower(p_make);
  v_model_key text := lower(p_model);
  -- The same words always file under the same subject in the audit log.
  v_subject uuid := md5(lower(p_make) || '|' || lower(p_model))::uuid;
  v_make public.catalog_makes;
  v_model public.catalog_models;
  v_make_added boolean := false;
  v_model_added boolean := false;
  v_cars integer := 0;
  v_fitments integer := 0;
  v_result jsonb;
begin
  if not public.is_admin() or public.admin_role() <> 'admin' or not exists (
    select 1 from jsonb_array_elements(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr', '[]'::jsonb)) m
    where m ->> 'method' in ('totp', 'mfa/totp')
      and (m ->> 'timestamp')::numeric between extract(epoch from now()) - 900 and extract(epoch from now()) + 60
  ) then
    raise exception 'Admin step-up required' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 1 or length(p_reason) > 4000 then
    raise exception 'A reason of 1–4000 characters is required';
  end if;
  if p_decision is null or p_decision not in ('list', 'leave') then
    raise exception 'Decision must be list or leave';
  end if;
  -- One decision about the list at a time, so two can't add the same car.
  perform pg_advisory_xact_lock(hashtextextended('drvn-car-list', 0));
  if not exists (select 1 from public.cars c where c.catalog_model_id is null and c.make_key = v_make_key and c.model_key = v_model_key)
     and not exists (select 1 from public.listing_fitments f where f.catalog_model_id is null and lower(f.make) = v_make_key and lower(f.model) = v_model_key) then
    raise exception 'No car or listing says this any more';
  end if;

  if p_decision = 'leave' then
    insert into public.unlisted_cars_left(make_key, model_key, reason, left_by) values (v_make_key, v_model_key, p_reason, v_actor)
    on conflict (make_key, model_key) do update set reason = excluded.reason, left_by = excluded.left_by, left_at = now();
    v_result := jsonb_build_object('decision', 'leave');
  else
    p_list_make := regexp_replace(btrim(coalesce(p_list_make, '')), '\s+', ' ', 'g');
    p_list_model := regexp_replace(btrim(coalesce(p_list_model, '')), '\s+', ' ', 'g');
    if char_length(p_list_make) not between 1 and 60 or char_length(p_list_model) not between 1 and 80 then
      raise exception 'Give a make of up to 60 characters and a model of up to 80';
    end if;
    select * into v_make from public.catalog_makes where lower(name) = lower(p_list_make);
    if not found then
      insert into public.catalog_makes(name, source) values (p_list_make, 'drvn_staff') returning * into v_make;
      v_make_added := true;
    end if;
    select * into v_model from public.catalog_models where make_id = v_make.id and lower(name) = lower(p_list_model);
    if not found then
      insert into public.catalog_models(make_id, name, source) values (v_make.id, p_list_model, 'drvn_staff') returning * into v_model;
      v_model_added := true;
    elsif v_model.hidden and not v_model.outside_us then
      raise exception '% % is kept out of the list. Use the name the list shows for this car', v_make.name, v_model.name;
    end if;

    update public.cars set make = v_make.name, model = v_model.name, catalog_make_id = v_make.id, catalog_model_id = v_model.id
     where catalog_model_id is null and make_key = v_make_key and model_key = v_model_key;
    get diagnostics v_cars = row_count;
    -- A part that already says this car for the same years needs it said once.
    delete from public.listing_fitments f using public.listing_fitments same
     where f.catalog_model_id is null and lower(f.make) = v_make_key and lower(f.model) = v_model_key
       and same.id <> f.id and same.listing_id = f.listing_id
       and lower(same.make) = lower(v_make.name) and lower(same.model) = lower(v_model.name)
       and same.year_start is not distinct from f.year_start and same.year_end is not distinct from f.year_end;
    -- The words only: listing_fitments_tie_to_list sets the ids from them.
    update public.listing_fitments set make = v_make.name, model = v_model.name
     where catalog_model_id is null and lower(make) = v_make_key and lower(model) = v_model_key;
    get diagnostics v_fitments = row_count;
    delete from public.unlisted_cars_left where make_key = v_make_key and model_key = v_model_key;
    v_result := jsonb_build_object('decision', 'list', 'make', v_make.name, 'model', v_model.name, 'makeId', v_make.id, 'modelId', v_model.id,
      'makeAdded', v_make_added, 'modelAdded', v_model_added, 'cars', v_cars, 'fitments', v_fitments);
  end if;

  insert into public.admin_audit_log (actor_id, action, subject_type, subject_id, reason, metadata)
  values (v_actor, 'car_list.' || case when p_decision = 'leave' then 'left' when v_model_added then 'added' else 'tied' end,
          'car_list', v_subject, p_reason,
          jsonb_build_object('phase', 'completed', 'typedMake', p_make, 'typedModel', p_model) || v_result);
  return v_result;
end;
$$;

-- ---------- catalogue seed ----------
-- Not US cars: the picker leaves these out. A row among the popular ones
-- gives up its place, since nothing hidden is popular.
update public.catalog_models mo
set hidden = true, outside_us = true, picker_order = null, updated_at = now()
from (values
  ('Abarth', '500'), ('Abarth', '595'), ('Abarth', '600E'), ('Abarth', '695'), ('Abarth', 'Punto'), ('Abarth', 'Spider'),
  ('Adler', 'Trumpf Junior'),
  ('Aion', 'Ut'), ('Aion', 'V'), ('Aion', 'Y Plus'),
  ('Aiways', 'U5'),
  ('Aixam', '500'), ('Aixam', 'Mac 500'), ('Aixam', 'Mega'),
  ('Alfa Romeo', '1300'), ('Alfa Romeo', '145'), ('Alfa Romeo', '146'), ('Alfa Romeo', '147'), ('Alfa Romeo', '147 GTA'), ('Alfa Romeo', '155'), ('Alfa Romeo', '156'), ('Alfa Romeo', '156 GTA'), ('Alfa Romeo', '159'), ('Alfa Romeo', '159 SW'), ('Alfa Romeo', '166'), ('Alfa Romeo', '33'), ('Alfa Romeo', '90'), ('Alfa Romeo', 'Alfa 6'), ('Alfa Romeo', 'Alfasud'), ('Alfa Romeo', 'Alfasud Sprint'), ('Alfa Romeo', 'Alfasud Ti'), ('Alfa Romeo', 'Brera'), ('Alfa Romeo', 'GT'), ('Alfa Romeo', 'GT 1300 Junior'), ('Alfa Romeo', 'GT Junior 1600'), ('Alfa Romeo', 'MiTo'),
  ('Alpina', 'B3'), ('Alpina', 'B3 Touring'), ('Alpina', 'B7'), ('Alpina', 'Bmw Alpina B5 Touring'), ('Alpina', 'Bmw Alpina D3'), ('Alpina', 'Bmw Alpina D5 Biturbo Touring'), ('Alpina', 'Bmw Alpina Roadster S'), ('Alpina', 'Bmw Alpina XD3 Biturbo'),
  ('Alpine', 'A106'), ('Alpine', 'A110'), ('Alpine', 'A110R'), ('Alpine', 'A290'), ('Alpine', 'A290 GT EV'), ('Alpine', 'A310'), ('Alpine', 'A390'),
  ('Alvis', 'Firefly'), ('Alvis', 'Silver Eagle'), ('Alvis', 'Speed 20'), ('Alvis', 'TA14'), ('Alvis', 'TA21'), ('Alvis', 'TC21'), ('Alvis', 'TC21/100'), ('Alvis', 'TD21'),
  ('American', 'AMX'), ('American', 'Rambler'),
  ('Armstrong Siddeley', 'Lancaster'), ('Armstrong Siddeley', 'Sapphire'), ('Armstrong Siddeley', 'Sapphire 346'), ('Armstrong Siddeley', 'Star Sapphire'), ('Armstrong Siddeley', 'Typhoon'), ('Armstrong Siddeley', 'Whitley'),
  ('Aston Martin', 'Cygnet'),
  ('Audi', '60'), ('Audi', 'A1'), ('Audi', 'A2'), ('Audi', 'Q2'), ('Audi', 'RSQ3'), ('Audi', 'S1'), ('Audi', 'S2'), ('Audi', 'SQ2'),
  ('Austin', '10'), ('Austin', '1100'), ('Austin', '12'), ('Austin', '12/4 Clifton'), ('Austin', '1300'), ('Austin', '14'), ('Austin', '16'), ('Austin', '1800'), ('Austin', '2200'), ('Austin', '3 Litre'), ('Austin', 'A10'), ('Austin', 'A30'), ('Austin', 'A35'), ('Austin', 'A40'), ('Austin', 'A50'), ('Austin', 'A55'), ('Austin', 'A60'), ('Austin', 'A90 Atlantic'), ('Austin', 'Allegro'), ('Austin', 'Ambassador'), ('Austin', 'Ascot'), ('Austin', 'Big Seven'), ('Austin', 'Cambridge'), ('Austin', 'Champ'), ('Austin', 'Clifton'), ('Austin', 'Eight'), ('Austin', 'FX4'), ('Austin', 'Gipsy'), ('Austin', 'Maestro'), ('Austin', 'Maxi'), ('Austin', 'Metro'), ('Austin', 'Metropolitan'), ('Austin', 'Montego'), ('Austin', 'Princess'), ('Austin', 'Princess 1100'), ('Austin', 'Seven'), ('Austin', 'Sheerline'), ('Austin', 'Westminster'),
  ('Austin-Morris', 'Mini'),
  ('Auto Union', '1000'), ('Auto Union', '1000-S'), ('Auto Union', '1000SP'), ('Auto Union', 'Dkw Munga'),
  ('Autozam', 'AZ-3'),
  ('BAIC', 'BJ30'), ('BAIC', 'BJ30E'), ('BAIC', 'BJ40'), ('BAIC', 'BJ60'), ('BAIC', 'X35'), ('BAIC', 'X55'), ('BAIC', 'X7'),
  ('Barkas', 'B1000'),
  ('Beauford', 'Open'), ('Beauford', 'Series 3'),
  ('Bedford', 'Ca'), ('Bedford', 'CF'), ('Bedford', 'CF250'),
  ('Berkeley', 'B95'),
  ('Bertone', 'Freeclimber 2'),
  ('BMW', 'Alpina B3'), ('BMW', 'Alpina B5'), ('BMW', 'iX1'), ('BMW', 'iX2'), ('BMW', 'M135i'), ('BMW', 'M535i'), ('BMW', 'M635CSi'),
  ('Bond', 'Bug'), ('Bond', 'Equipe'), ('Bond', 'Minicar'),
  ('Borgward', 'Isabella'), ('Borgward', 'Isabella Ts'),
  ('Bristol', '400'), ('Bristol', '401'), ('Bristol', '402'), ('Bristol', '403'), ('Bristol', '405'), ('Bristol', '406'), ('Bristol', '407'), ('Bristol', '408'), ('Bristol', '409'), ('Bristol', '410'), ('Bristol', '411'), ('Bristol', 'Beaufighter'), ('Bristol', 'Blenheim 3'), ('Bristol', 'Brigand'),
  ('BYD', 'Atto 2'), ('BYD', 'Atto 3'), ('BYD', 'Atto 3 Evo'), ('BYD', 'Dolphin'), ('BYD', 'Dolphin G'), ('BYD', 'Dolphin Surf'), ('BYD', 'E6'), ('BYD', 'Han'), ('BYD', 'M6'), ('BYD', 'Seagull'), ('BYD', 'Seal'), ('BYD', 'Seal 6'), ('BYD', 'Seal Design EV'), ('BYD', 'Seal U'), ('BYD', 'Sealion 5'), ('BYD', 'Sealion 6'), ('BYD', 'Sealion 7'), ('BYD', 'Song Pro'), ('BYD', 'Tang'), ('BYD', 'Tang EV'), ('BYD', 'Yuan Plus'), ('BYD', 'Yuan Pro'),
  ('Cadillac', 'BLS'),
  ('Carbodies', 'Fairway'), ('Carbodies', 'Taxi'),
  ('Chamonix', 'Spyder'),
  ('Changan', 'Deepal S07 EV'), ('Changan', 'Lumin L Dc'), ('Changan', 'Uni-K'),
  ('Chery', 'EQ1'), ('Chery', 'iCAUR 03'), ('Chery', 'Icaur V23'), ('Chery', 'Jaecoo J5'), ('Chery', 'Jaecoo J7'), ('Chery', 'Jaecoo J8'), ('Chery', 'Jetour X70'), ('Chery', 'Omoda 5'), ('Chery', 'Omoda 9'), ('Chery', 'Tiggo 2'), ('Chery', 'Tiggo 2 Pro'), ('Chery', 'Tiggo 4'), ('Chery', 'Tiggo 4 Pro'), ('Chery', 'Tiggo 7'), ('Chery', 'Tiggo 7 Pro'), ('Chery', 'Tiggo 8'), ('Chery', 'Tiggo 9'),
  ('Chevrolet', 'Epica'), ('Chevrolet', 'Evanda'), ('Chevrolet', 'Kalos'), ('Chevrolet', 'Lacetti'), ('Chevrolet', 'Matiz'), ('Chevrolet', 'Niva'), ('Chevrolet', 'Nubira'), ('Chevrolet', 'Optra'), ('Chevrolet', 'Orlando'), ('Chevrolet', 'Tacuma'), ('Chevrolet', 'Trans Sport'),
  ('Chrysler', '180'), ('Chrysler', 'Avenger'), ('Chrysler', 'Dynasty'), ('Chrysler', 'Intrepid'), ('Chrysler', 'Neon'), ('Chrysler', 'Stratus'), ('Chrysler', 'Valiant'), ('Chrysler', 'Vision'), ('Chrysler', 'Ypsilon'),
  ('Citroën', '11'), ('Citroën', '15CV'), ('Citroën', '5 Cv'), ('Citroën', 'Acadiane'), ('Citroën', 'Ami'), ('Citroën', 'Ami 6'), ('Citroën', 'Ami Super'), ('Citroën', 'AMI8'), ('Citroën', 'AX'), ('Citroën', 'B11'), ('Citroën', 'B12'), ('Citroën', 'BX'), ('Citroën', 'C-Crosser'), ('Citroën', 'C-Elysee'), ('Citroën', 'C-Zero'), ('Citroën', 'C1'), ('Citroën', 'C2'), ('Citroën', 'C25'), ('Citroën', 'C3'), ('Citroën', 'C3 Aircross'), ('Citroën', 'C3 Picasso'), ('Citroën', 'C3 Pluriel'), ('Citroën', 'C4'), ('Citroën', 'C4 Aircross'), ('Citroën', 'C4 Cactus'), ('Citroën', 'C4 Grand Picasso'), ('Citroën', 'C4 Picasso'), ('Citroën', 'C4 Spacetourer'), ('Citroën', 'C4X'), ('Citroën', 'C5'), ('Citroën', 'C5 Aircross'), ('Citroën', 'C5 X'), ('Citroën', 'C6'), ('Citroën', 'C6F'), ('Citroën', 'C8'), ('Citroën', 'DS 7 Crossback'), ('Citroën', 'DS3'), ('Citroën', 'DS4'), ('Citroën', 'DS5'), ('Citroën', 'Dyane'), ('Citroën', 'ë-C3'), ('Citroën', 'E-C3 Aircross'), ('Citroën', 'ë-C4'), ('Citroën', 'E-C4 X'), ('Citroën', 'Evasion'), ('Citroën', 'Grand C4 Picasso'), ('Citroën', 'Grand C4 Spacetourer'), ('Citroën', 'GS'), ('Citroën', 'GSA'), ('Citroën', 'ID20'), ('Citroën', 'LNA'), ('Citroën', 'Nemo'), ('Citroën', 'Saxo'), ('Citroën', 'Spacetourer'), ('Citroën', 'Visa'), ('Citroën', 'Xantia'), ('Citroën', 'XM'), ('Citroën', 'Xsara'), ('Citroën', 'Xsara Picasso'), ('Citroën', 'ZX'),
  ('Commer', 'Cob'),
  ('Cupra', 'Ateca'), ('Cupra', 'Born'), ('Cupra', 'Formentor'), ('Cupra', 'Leon'), ('Cupra', 'Raval'), ('Cupra', 'Tavascan'), ('Cupra', 'Terramar'),
  ('Dacia', '1310'), ('Dacia', 'Bigster'), ('Dacia', 'Duster'), ('Dacia', 'Jogger'), ('Dacia', 'Logan'), ('Dacia', 'Sandero'), ('Dacia', 'Sandero Stepway'), ('Dacia', 'Spring'),
  ('Daewoo', 'Cielo'), ('Daewoo', 'Espero'), ('Daewoo', 'Evanda'), ('Daewoo', 'Gentra'), ('Daewoo', 'Kalos'), ('Daewoo', 'Lacetti'), ('Daewoo', 'Magnus'), ('Daewoo', 'Matiz'), ('Daewoo', 'Musso'), ('Daewoo', 'Nexia'), ('Daewoo', 'Racer'), ('Daewoo', 'Rezzo'), ('Daewoo', 'Sens'), ('Daewoo', 'Tacuma'), ('Daewoo', 'Tico'),
  ('Daihatsu', 'Applause'), ('Daihatsu', 'Charade GT Ti'), ('Daihatsu', 'Charmant'), ('Daihatsu', 'Cuore'), ('Daihatsu', 'F20'), ('Daihatsu', 'Feroza'), ('Daihatsu', 'Fourtrak'), ('Daihatsu', 'Gran Move'), ('Daihatsu', 'Materia'), ('Daihatsu', 'Move'), ('Daihatsu', 'Sirion'), ('Daihatsu', 'Taft'), ('Daihatsu', 'Tanto'), ('Daihatsu', 'Terios'), ('Daihatsu', 'Thor'), ('Daihatsu', 'Trevis'), ('Daihatsu', 'Wake'), ('Daihatsu', 'Yrv'),
  ('Daimler', '250'), ('Daimler', '250 V8'), ('Daimler', '420'), ('Daimler', 'Century'), ('Daimler', 'Conquest'), ('Daimler', 'Consort'), ('Daimler', 'DB18'), ('Daimler', 'Double Six'), ('Daimler', 'DS420'), ('Daimler', 'Light 15'), ('Daimler', 'Majestic'), ('Daimler', 'Majestic Major'), ('Daimler', 'One O Four'), ('Daimler', 'Regency'), ('Daimler', 'Sovereign'), ('Daimler', 'Super Eight'), ('Daimler', 'Super V8'), ('Daimler', 'V8'), ('Daimler', 'V8250'), ('Daimler', 'XJ40'), ('Daimler', 'XJ6'),
  ('Datsun', '1000'), ('Datsun', '100A'), ('Datsun', '120'), ('Datsun', '120 Y'), ('Datsun', '120A'), ('Datsun', '1300'), ('Datsun', '140'), ('Datsun', '1400'), ('Datsun', '140Y'), ('Datsun', '1600 Sss'), ('Datsun', '160J'), ('Datsun', '160J Sss'), ('Datsun', '180 Sx'), ('Datsun', '180B'), ('Datsun', '200L'), ('Datsun', '220C'), ('Datsun', '260 C'), ('Datsun', '280C'), ('Datsun', 'Cedric'), ('Datsun', 'Cherry'), ('Datsun', 'Laurel'), ('Datsun', 'Silvia'), ('Datsun', 'Sunny'),
  ('Deepal', 'S05'), ('Deepal', 'S07'),
  ('Delage', 'D1'), ('Delage', 'D6-70'), ('Delage', 'D8'),
  ('Denza', 'B8'), ('Denza', 'D9'), ('Denza', 'D9 Fwd'),
  ('DFSK', '580'), ('DFSK', 'E5'), ('DFSK', 'Fengon 500'), ('DFSK', 'Fengon 600'), ('DFSK', 'Seres 3'),
  ('Dodge', 'Kingsway'), ('Dodge', 'Phoenix'),
  ('Dongfeng', 'Box'),
  ('Donkervoort', 'D8'), ('Donkervoort', 'D8GTO'), ('Donkervoort', 'F22'), ('Donkervoort', 'Gto-RS'),
  ('DS', 'DS 3'), ('DS', 'DS 5'), ('DS', 'DS 7'), ('DS', 'DS 9'), ('DS', 'DS N°4'), ('DS', 'DS N°8'),
  ('E.go', 'Life'),
  ('EBRO', 'S400'), ('EBRO', 'S700'), ('EBRO', 'S700 HEV'),
  ('FAW', 'E-HS9'), ('FAW', 'Hongqi EHS7'),
  ('Fiat', '125'), ('Fiat', '126'), ('Fiat', '127'), ('Fiat', '130'), ('Fiat', '1300'), ('Fiat', '132'), ('Fiat', '133'), ('Fiat', '1600'), ('Fiat', '2300'), ('Fiat', '501'), ('Fiat', '508'), ('Fiat', '509'), ('Fiat', '514'), ('Fiat', '520'), ('Fiat', '900'), ('Fiat', 'Abarth 595'), ('Fiat', 'Abarth 695'), ('Fiat', 'Albea'), ('Fiat', 'Argenta'), ('Fiat', 'Barchetta'), ('Fiat', 'Bravo'), ('Fiat', 'Cinquecento'), ('Fiat', 'Coupe'), ('Fiat', 'Coupe Turbo'), ('Fiat', 'Croma'), ('Fiat', 'Fiorino'), ('Fiat', 'Freemont'), ('Fiat', 'Grande Panda'), ('Fiat', 'Grande Punto'), ('Fiat', 'Idea'), ('Fiat', 'Linea'), ('Fiat', 'Marea'), ('Fiat', 'Multipla'), ('Fiat', 'Palio Weekend'), ('Fiat', 'Panda'), ('Fiat', 'Punto'), ('Fiat', 'Punto Abarth'), ('Fiat', 'Punto GT'), ('Fiat', 'Qubo'), ('Fiat', 'Regata'), ('Fiat', 'Ritmo'), ('Fiat', 'Sedici'), ('Fiat', 'Seicento'), ('Fiat', 'Stilo'), ('Fiat', 'Tempra'), ('Fiat', 'Tipo'), ('Fiat', 'Ulysse'), ('Fiat', 'Uno'), ('Fiat', 'Uno Turbo'),
  ('Ford', 'Anglia'), ('Ford', 'B-Max'), ('Ford', 'Consul'), ('Ford', 'Consul 315'), ('Ford', 'Corsair'), ('Ford', 'Cougar'), ('Ford', 'Econovan'), ('Ford', 'Eifel'), ('Ford', 'Everest'), ('Ford', 'Figo'), ('Ford', 'Galaxy'), ('Ford', 'Grand C-Max'), ('Ford', 'Ka'), ('Ford', 'Kuga'), ('Ford', 'Laser'), ('Ford', 'Model Y'), ('Ford', 'Mondeo'), ('Ford', 'Orion'), ('Ford', 'Pilot'), ('Ford', 'Popular'), ('Ford', 'Prefect'), ('Ford', 'Puma'), ('Ford', 'RS 1600'), ('Ford', 'RS 2000'), ('Ford', 'S-Max'), ('Ford', 'Sapphire'), ('Ford', 'Scorpio'), ('Ford', 'Sierra'), ('Ford', 'Sierra XR4i'), ('Ford', 'Sierra XR4X4'), ('Ford', 'Street Ka'), ('Ford', 'Taunus'), ('Ford', 'Taunus 12M'), ('Ford', 'Taunus 15M'), ('Ford', 'Taunus 17M'), ('Ford', 'Taunus 20M'), ('Ford', 'Telstar'), ('Ford', 'Territory'), ('Ford', 'Tourneo'), ('Ford', 'Vedette'), ('Ford', 'Zephyr'), ('Ford', 'Zodiac'),
  ('FSO', 'Polonez'),
  ('GAC', 'Aion'), ('GAC', 'GS3'), ('GAC', 'M8'),
  ('GAZ', '21'), ('GAZ', '24'), ('GAZ', '2401'), ('GAZ', '69'), ('GAZ', '69M'), ('GAZ', 'Volga'),
  ('Geely', 'E5'), ('Geely', 'Emgrand 7'), ('Geely', 'EX5'), ('Geely', 'Galaxy E5'), ('Geely', 'LC'), ('Geely', 'Mk'), ('Geely', 'Starray EM-i'),
  ('Ginetta', 'G15'), ('Ginetta', 'G4'), ('Ginetta', 'G40'),
  ('Goggomobil', 'T400'),
  ('Goliath', '1100'), ('Goliath', 'Hansa 1100'),
  ('Great Wall', 'Haval H6'), ('Great Wall', 'Haval Jolion'), ('Great Wall', 'Ora 03'), ('Great Wall', 'Ora 07'), ('Great Wall', 'Ora Funky Cat'), ('Great Wall', 'Tank 300'), ('Great Wall', 'Tank 500'), ('Great Wall', 'Voleex C30'), ('Great Wall', 'Wey 03'), ('Great Wall', 'Wey G9'),
  ('Haval', 'H2'), ('Haval', 'H6'), ('Haval', 'H6 GT'), ('Haval', 'H9'), ('Haval', 'Jolion'),
  ('Hillman', 'Avenger'), ('Hillman', 'Hunter'), ('Hillman', 'Husky'), ('Hillman', 'Imp'), ('Hillman', 'Imp Super'), ('Hillman', 'Minx'), ('Hillman', 'Super Minx'),
  ('Holden', 'Acadia'), ('Holden', 'Astra'), ('Holden', 'Barina'), ('Holden', 'Berlina'), ('Holden', 'Calais'), ('Holden', 'Captiva'), ('Holden', 'Colorado'), ('Holden', 'Commodore'), ('Holden', 'Commodore SS'), ('Holden', 'Crewman'), ('Holden', 'Cruze'), ('Holden', 'Equinox'), ('Holden', 'Kingswood'), ('Holden', 'Malibu'), ('Holden', 'Maloo'), ('Holden', 'Monaro'), ('Holden', 'Spark'), ('Holden', 'Torana'), ('Holden', 'Trailblazer'), ('Holden', 'Trax'), ('Holden', 'Ute'),
  ('Honda', 'Accord Aerodeck'), ('Honda', 'Accord Euro-R'), ('Honda', 'Accord Type R'), ('Honda', 'Airwave'), ('Honda', 'Ballade'), ('Honda', 'Civic Aerodeck'), ('Honda', 'Civic Shuttle'), ('Honda', 'Concerto'), ('Honda', 'Crossroad'), ('Honda', 'E'), ('Honda', 'E:N1'), ('Honda', 'E:NY1'), ('Honda', 'Edix'), ('Honda', 'Elysion'), ('Honda', 'FR-V'), ('Honda', 'Freed'), ('Honda', 'Grace'), ('Honda', 'Inspire'), ('Honda', 'Jade'), ('Honda', 'Jazz'), ('Honda', 'Lagreat'), ('Honda', 'Legend'), ('Honda', 'Logo'), ('Honda', 'Mobilio'), ('Honda', 'N-Box'), ('Honda', 'N-One'), ('Honda', 'N-Van'), ('Honda', 'N-Wgn'), ('Honda', 'N360'), ('Honda', 'Quintet'), ('Honda', 'S-MX'), ('Honda', 'S660'), ('Honda', 'Saber'), ('Honda', 'Shuttle'), ('Honda', 'Stepwgn'), ('Honda', 'Stream'), ('Honda', 'Torneo'), ('Honda', 'Vezel'), ('Honda', 'Vigor'), ('Honda', 'WR-V'), ('Honda', 'Zest'), ('Honda', 'ZR-V'),
  ('Hongqi', 'E-HS9'),
  ('Hotchkiss', '480'),
  ('Humber', '12'), ('Humber', 'Hawk'), ('Humber', 'Humberette'), ('Humber', 'Imperial'), ('Humber', 'Pullman'), ('Humber', 'Sceptre'), ('Humber', 'Snipe'), ('Humber', 'Super Snipe'),
  ('Hyundai', 'Amica'), ('Hyundai', 'Atos'), ('Hyundai', 'Atoz'), ('Hyundai', 'Avante'), ('Hyundai', 'Bayon'), ('Hyundai', 'Centennial'), ('Hyundai', 'Coupe'), ('Hyundai', 'Creta'), ('Hyundai', 'Galloper'), ('Hyundai', 'Getz'), ('Hyundai', 'Grand i10'), ('Hyundai', 'Grand Santa Fe'), ('Hyundai', 'Grand Starex'), ('Hyundai', 'Grandeur'), ('Hyundai', 'H-1'), ('Hyundai', 'H100'), ('Hyundai', 'H200'), ('Hyundai', 'i10'), ('Hyundai', 'i20'), ('Hyundai', 'i20 N'), ('Hyundai', 'i30'), ('Hyundai', 'i30 N'), ('Hyundai', 'i40'), ('Hyundai', 'i45'), ('Hyundai', 'i800'), ('Hyundai', 'iLoad'), ('Hyundai', 'iMax'), ('Hyundai', 'Inster'), ('Hyundai', 'ix20'), ('Hyundai', 'ix35'), ('Hyundai', 'ix55'), ('Hyundai', 'Kauai'), ('Hyundai', 'Lantra'), ('Hyundai', 'Lavita'), ('Hyundai', 'Matrix'), ('Hyundai', 'Pony'), ('Hyundai', 'Santamo'), ('Hyundai', 'Solaris'), ('Hyundai', 'Starex'), ('Hyundai', 'Stargazer'), ('Hyundai', 'Staria'), ('Hyundai', 'Stellar'), ('Hyundai', 'Terracan'), ('Hyundai', 'Trajet'), ('Hyundai', 'Tuscani'),
  ('Infiniti', 'EX25'), ('Infiniti', 'EX30'), ('Infiniti', 'EX30D'), ('Infiniti', 'FX30'), ('Infiniti', 'FX30D'), ('Infiniti', 'FX50S'), ('Infiniti', 'M25'), ('Infiniti', 'Q30'), ('Infiniti', 'Q30S'),
  ('Innocenti', 'Mini'),
  ('Iso', 'Grifo'),
  ('Iso Rivolta', 'Lele'),
  ('Isuzu', 'Bellett'), ('Isuzu', 'Bighorn'), ('Isuzu', 'D-Max'), ('Isuzu', 'MU'), ('Isuzu', 'MU-X'), ('Isuzu', 'Piazza Turbo'),
  ('IZh', '2125'),
  ('JAC', 'JS4'), ('JAC', 'JS6'),
  ('Jaecoo', '5 Pure'), ('Jaecoo', 'Jaecoo 5'), ('Jaecoo', 'Jaecoo 6'), ('Jaecoo', 'Jaecoo 7'), ('Jaecoo', 'Jaecoo 8'),
  ('Jeep', 'Avenger'),
  ('Jetour', 'Dashing'), ('Jetour', 'T1'), ('Jetour', 'T1 I-Dm'), ('Jetour', 'T2'), ('Jetour', 'X50'), ('Jetour', 'X70 Plus'),
  ('KGM', 'Actyon'), ('KGM', 'Korando'), ('KGM', 'Rexton'), ('KGM', 'Tivoli'), ('KGM', 'Torres'), ('KGM', 'Torres Evx'),
  ('Kia', 'Avella'), ('Kia', 'Carens'), ('Kia', 'Ceed'), ('Kia', 'Cerato'), ('Kia', 'Clarus'), ('Kia', 'Credos'), ('Kia', 'E-Niro'), ('Kia', 'EV2'), ('Kia', 'EV5'), ('Kia', 'Joice'), ('Kia', 'K2500'), ('Kia', 'K3'), ('Kia', 'K7'), ('Kia', 'Magentis'), ('Kia', 'Mentor'), ('Kia', 'Mohave'), ('Kia', 'Morning'), ('Kia', 'Opirus'), ('Kia', 'Picanto'), ('Kia', 'Pregio'), ('Kia', 'Pride'), ('Kia', 'Pro Ceed'), ('Kia', 'PV5'), ('Kia', 'Retona'), ('Kia', 'Shuma'), ('Kia', 'Stonic'), ('Kia', 'Venga'), ('Kia', 'X Ceed'),
  ('Krismar', 'Elite'),
  ('KTM', 'X-Bow'),
  ('Lada', '110'), ('Lada', '111'), ('Lada', '1117'), ('Lada', '1119'), ('Lada', '112'), ('Lada', '1200'), ('Lada', '1300'), ('Lada', '1500'), ('Lada', '1600'), ('Lada', '2101'), ('Lada', '2102'), ('Lada', '2103'), ('Lada', '2104'), ('Lada', '2105'), ('Lada', '2106'), ('Lada', '2107'), ('Lada', '2109'), ('Lada', '2121'), ('Lada', '2172'), ('Lada', '2192'), ('Lada', '2194'), ('Lada', '4X4'), ('Lada', '4X4 Urban'), ('Lada', 'Cossack'), ('Lada', 'Granta'), ('Lada', 'Largus'), ('Lada', 'Niva'), ('Lada', 'Samara'), ('Lada', 'Vesta'), ('Lada', 'Xray'),
  ('Lagonda', 'LG45'), ('Lagonda', 'LG45 Rapide'), ('Lagonda', 'LG6'), ('Lagonda', 'M45'), ('Lagonda', 'Rapier'), ('Lagonda', 'V12'),
  ('Lanchester', '10HP'),
  ('Lancia', '2000'), ('Lancia', 'Aprilia'), ('Lancia', 'Beta 2000'), ('Lancia', 'Dedra'), ('Lancia', 'Gamma'), ('Lancia', 'Grand Voyager'), ('Lancia', 'Kappa'), ('Lancia', 'Lybra'), ('Lancia', 'Musa'), ('Lancia', 'Phedra'), ('Lancia', 'Prisma'), ('Lancia', 'Thema'), ('Lancia', 'Thesis'), ('Lancia', 'Trevi'), ('Lancia', 'Voyager'), ('Lancia', 'Y'), ('Lancia', 'Y10'), ('Lancia', 'Ypsilon'),
  ('LDV', 'Convoy'), ('LDV', 'Maxus'), ('LDV', 'V80'),
  ('Leapmotor', 'B05'), ('Leapmotor', 'B10'), ('Leapmotor', 'C10'), ('Leapmotor', 'T03'),
  ('LEVC', 'TX'),
  ('Lexus', 'LBX'), ('Lexus', 'LM'),
  ('Leyland', 'Mini'), ('Leyland', 'Mini 1000'), ('Leyland', 'Mini 850'), ('Leyland', 'Mini Clubman'), ('Leyland', 'Mini Moke'), ('Leyland', 'Princess'), ('Leyland', 'Sherpa'),
  ('Livan', 'X3 Pro'),
  ('Lloyd', 'Alexander'), ('Lloyd', 'Alexander Ts'), ('Lloyd', 'Arabella'),
  ('Lotus', 'Emeya'), ('Lotus', 'Emeya S'), ('Lotus', 'Europa S'), ('Lotus', 'Excel'),
  ('Luaz', '969A'),
  ('Lynk & Co', '01'), ('Lynk & Co', '02'), ('Lynk & Co', '08'), ('Lynk & Co', 'GX6'),
  ('Marlin', 'Berlinetta'),
  ('Maserati', '3200 GT'), ('Maserati', '424'), ('Maserati', 'Karif'), ('Maserati', 'Shamal'),
  ('Matra', 'Bagheera'), ('Matra', 'Murena'),
  ('Maxus', 'eDeliver 9'), ('Maxus', 'Euniq 5'), ('Maxus', 'Euniq 6'), ('Maxus', 'Mifa 9'), ('Maxus', 'V80'),
  ('Mazda', '1000'), ('Mazda', '121'), ('Mazda', '1300'), ('Mazda', '1500'), ('Mazda', '1600'), ('Mazda', '818'), ('Mazda', 'Atenza'), ('Mazda', 'Axela'), ('Mazda', 'Biante'), ('Mazda', 'Bongo'), ('Mazda', 'BT50'), ('Mazda', 'Capella'), ('Mazda', 'Carol'), ('Mazda', 'Cronos'), ('Mazda', 'CX-60'), ('Mazda', 'CX-6e'), ('Mazda', 'CX-8'), ('Mazda', 'CX-80'), ('Mazda', 'Demio'), ('Mazda', 'E Series'), ('Mazda', 'Eunos'), ('Mazda', 'Familia'), ('Mazda', 'MAZDA6e'), ('Mazda', 'Persona'), ('Mazda', 'Premacy'), ('Mazda', 'Roadster'), ('Mazda', 'Sentia'), ('Mazda', 'Verisa'), ('Mazda', 'Xedos 6'), ('Mazda', 'Xedos 9'),
  ('Mercedes-Benz', '200 D'), ('Mercedes-Benz', '200 E'), ('Mercedes-Benz', '200 GE'), ('Mercedes-Benz', '200 T'), ('Mercedes-Benz', '220 E'), ('Mercedes-Benz', '230 B'), ('Mercedes-Benz', '230 CE'), ('Mercedes-Benz', '230 E'), ('Mercedes-Benz', '230 G'), ('Mercedes-Benz', '230 GE'), ('Mercedes-Benz', '230 T'), ('Mercedes-Benz', '240 GD'), ('Mercedes-Benz', '250 CE'), ('Mercedes-Benz', '250 D'), ('Mercedes-Benz', '250 GD'), ('Mercedes-Benz', '250 SEC'), ('Mercedes-Benz', '260 SE'), ('Mercedes-Benz', '280 GE'), ('Mercedes-Benz', '280 SLC'), ('Mercedes-Benz', '280 TE'), ('Mercedes-Benz', '290 GD'), ('Mercedes-Benz', '300 GD'), ('Mercedes-Benz', '300 GE'), ('Mercedes-Benz', '300 SL-24'), ('Mercedes-Benz', '320 CE'), ('Mercedes-Benz', '320 E'), ('Mercedes-Benz', '350 GD'), ('Mercedes-Benz', '350 S'), ('Mercedes-Benz', '350 SE'), ('Mercedes-Benz', '420 SE'), ('Mercedes-Benz', '420 SEC'), ('Mercedes-Benz', '420 SL'), ('Mercedes-Benz', '500 S'), ('Mercedes-Benz', '500 SE'), ('Mercedes-Benz', '600 SE'), ('Mercedes-Benz', 'CLC'), ('Mercedes-Benz', 'EQA'), ('Mercedes-Benz', 'EQC'), ('Mercedes-Benz', 'EQT'), ('Mercedes-Benz', 'EQV'), ('Mercedes-Benz', 'Marco Polo'), ('Mercedes-Benz', 'T-Class'), ('Mercedes-Benz', 'V-Class'), ('Mercedes-Benz', 'Vaneo'), ('Mercedes-Benz', 'Vario'), ('Mercedes-Benz', 'Vito'),
  ('MG', '1300'), ('MG', 'Cyberster'), ('MG', 'EHS'), ('MG', 'GS'), ('MG', 'HS'), ('MG', 'IM5'), ('MG', 'IM6'), ('MG', 'J2'), ('MG', 'Maestro'), ('MG', 'Magna'), ('MG', 'Marvel R'), ('MG', 'Metro'), ('MG', 'MG3'), ('MG', 'MG4'), ('MG', 'MG5'), ('MG', 'MG6'), ('MG', 'MGF'), ('MG', 'MGS5 EV'), ('MG', 'MGS6 EV'), ('MG', 'MGS9 PHEV'), ('MG', 'Montego'), ('MG', 'PB'), ('MG', 'Q-Type'), ('MG', 'RV8'), ('MG', 'SA'), ('MG', 'VA'), ('MG', 'YA'), ('MG', 'YB'), ('MG', 'YT'), ('MG', 'ZR'), ('MG', 'ZS'), ('MG', 'ZS EV'), ('MG', 'ZT'),
  ('Mini', 'Aceman'), ('Mini', 'JCW E'),
  ('Mitsubishi', 'Airtrek'), ('Mitsubishi', 'ASX'), ('Mitsubishi', 'Attrage'), ('Mitsubishi', 'Carisma'), ('Mitsubishi', 'Celeste'), ('Mitsubishi', 'Challenger'), ('Mitsubishi', 'Chariot'), ('Mitsubishi', 'Colt'), ('Mitsubishi', 'Dion'), ('Mitsubishi', 'Galloper'), ('Mitsubishi', 'Grandis'), ('Mitsubishi', 'L300'), ('Mitsubishi', 'L400'), ('Mitsubishi', 'Minica'), ('Mitsubishi', 'Nativa'), ('Mitsubishi', 'Pajero Junior'), ('Mitsubishi', 'Pajero Pinin'), ('Mitsubishi', 'Pajero Sport'), ('Mitsubishi', 'RVR'), ('Mitsubishi', 'Sapporo'), ('Mitsubishi', 'Shogun'), ('Mitsubishi', 'Space Gear'), ('Mitsubishi', 'Space Runner'), ('Mitsubishi', 'Space Star'), ('Mitsubishi', 'Space Wagon'), ('Mitsubishi', 'Triton'), ('Mitsubishi', 'Xforce'), ('Mitsubishi', 'Xpander'), ('Mitsubishi', 'Xpander Cross'),
  ('Mitsuoka', 'Orochi'), ('Mitsuoka', 'Viewt'),
  ('Morris', '1100'), ('Morris', '1300'), ('Morris', '1300 GT'), ('Morris', '1800'), ('Morris', '2200'), ('Morris', '850'), ('Morris', 'Cowley'), ('Morris', 'Eight'), ('Morris', 'Isis'), ('Morris', 'Ital'), ('Morris', 'Marina'), ('Morris', 'Oxford'), ('Morris', 'Ten'),
  ('Moskvich', '408'), ('Moskvich', '412'),
  ('Neta', 'V'), ('Neta', 'V-II'), ('Neta', 'X'),
  ('Nio', 'EL6'), ('Nio', 'EL8'), ('Nio', 'ET5'), ('Nio', 'ET7'), ('Nio', 'Firefly'),
  ('Nissan', '100NX'), ('Nissan', 'Almera'), ('Nissan', 'Almera Tino'), ('Nissan', 'Avenir'), ('Nissan', 'Bluebird'), ('Nissan', 'Bolero'), ('Nissan', 'Cherry'), ('Nissan', 'Dualis'), ('Nissan', 'Elgrand'), ('Nissan', 'Fuga'), ('Nissan', 'Kubistar'), ('Nissan', 'Lafesta'), ('Nissan', 'Langley'), ('Nissan', 'Latio'), ('Nissan', 'Leopard'), ('Nissan', 'March'), ('Nissan', 'Micra'), ('Nissan', 'Mistral'), ('Nissan', 'Navara'), ('Nissan', 'Note'), ('Nissan', 'Pixo'), ('Nissan', 'Prairie'), ('Nissan', 'Presage'), ('Nissan', 'Presea'), ('Nissan', 'Primastar'), ('Nissan', 'Primera'), ('Nissan', 'Qashqai'), ('Nissan', 'Rasheen'), ('Nissan', 'Safari'), ('Nissan', 'Sakura'), ('Nissan', 'Serena'), ('Nissan', 'Sunny'), ('Nissan', 'Sylphy'), ('Nissan', 'Teana'), ('Nissan', 'Terra'), ('Nissan', 'Terrano'), ('Nissan', 'Tiida'), ('Nissan', 'Tino'), ('Nissan', 'Urvan'), ('Nissan', 'Vanette'), ('Nissan', 'Wingroad'), ('Nissan', 'X-Trail'),
  ('NSU', '1000'), ('NSU', '110'), ('NSU', '1200'), ('NSU', 'Prinz'), ('NSU', 'Prinz 1000'), ('NSU', 'Prinz 4'), ('NSU', 'Ro 80'), ('NSU', 'Spider'),
  ('Omoda', 'Omoda 5'), ('Omoda', 'Omoda 7'), ('Omoda', 'Omoda 9'), ('Omoda', 'Omoda E5'),
  ('Opel', 'Adam'), ('Opel', 'Admiral'), ('Opel', 'Agila'), ('Opel', 'Ampera'), ('Opel', 'Ampera-e'), ('Opel', 'Antara'), ('Opel', 'Ascona'), ('Opel', 'Astra'), ('Opel', 'Astra OPC'), ('Opel', 'Calibra'), ('Opel', 'Cascada'), ('Opel', 'Commodore'), ('Opel', 'Corsa'), ('Opel', 'Corsa OPC'), ('Opel', 'Crossland'), ('Opel', 'Diplomat'), ('Opel', 'Frontera'), ('Opel', 'Grandland'), ('Opel', 'Insignia'), ('Opel', 'Kapitan'), ('Opel', 'Karl'), ('Opel', 'Lotus Omega'), ('Opel', 'Meriva'), ('Opel', 'Mokka'), ('Opel', 'Monterey'), ('Opel', 'Monza'), ('Opel', 'Olympia'), ('Opel', 'Omega'), ('Opel', 'Rekord'), ('Opel', 'Roadster'), ('Opel', 'Senator'), ('Opel', 'Signum'), ('Opel', 'Sintra'), ('Opel', 'Speedster'), ('Opel', 'Tigra'), ('Opel', 'Vectra'), ('Opel', 'Zafira'),
  ('Ora', 'Good Cat'),
  ('Panhard', '24BT'), ('Panhard', 'Dyna'), ('Panhard', 'PL17'), ('Panhard', 'PL17 Tigre'),
  ('Panther', 'Kallista'), ('Panther', 'Lima'),
  ('Perodua', 'Alza'), ('Perodua', 'Aruz'), ('Perodua', 'Ativa'), ('Perodua', 'Axia'), ('Perodua', 'Bezza'), ('Perodua', 'Myvi'), ('Perodua', 'Traz'),
  ('Peugeot', '1007'), ('Peugeot', '104'), ('Peugeot', '106'), ('Peugeot', '107'), ('Peugeot', '108'), ('Peugeot', '2008'), ('Peugeot', '201'), ('Peugeot', '202'), ('Peugeot', '203'), ('Peugeot', '204'), ('Peugeot', '206'), ('Peugeot', '206 RC'), ('Peugeot', '207'), ('Peugeot', '208'), ('Peugeot', '208 GTI'), ('Peugeot', '3008'), ('Peugeot', '301'), ('Peugeot', '302'), ('Peugeot', '305'), ('Peugeot', '306'), ('Peugeot', '307'), ('Peugeot', '308'), ('Peugeot', '308 GTI'), ('Peugeot', '309'), ('Peugeot', '4007'), ('Peugeot', '4008'), ('Peugeot', '406'), ('Peugeot', '407'), ('Peugeot', '408'), ('Peugeot', '5008'), ('Peugeot', '508'), ('Peugeot', '605'), ('Peugeot', '607'), ('Peugeot', '806'), ('Peugeot', '807'), ('Peugeot', 'Bipper'), ('Peugeot', 'E-2008'), ('Peugeot', 'E-208'), ('Peugeot', 'E-5008'), ('Peugeot', 'Horizon'), ('Peugeot', 'Ion'), ('Peugeot', 'Landtrek'), ('Peugeot', 'RCZ'), ('Peugeot', 'Traveller'),
  ('PGO', 'Cevennes'),
  ('Piaggio', 'Ape'),
  ('Polski-Fiat', '126P'),
  ('Pontiac', 'Acadian'), ('Pontiac', 'Beaumont'), ('Pontiac', 'Firefly'), ('Pontiac', 'Laurentian'), ('Pontiac', 'Strato Chief'), ('Pontiac', 'Wave'),
  ('Prince', 'Gloria 6'),
  ('Princess', '1800 Hl'),
  ('Proton', 'E.mas 5'), ('Proton', 'E.mas 7'), ('Proton', 'Gen 2'), ('Proton', 'Iriz'), ('Proton', 'Persona'), ('Proton', 'S70'), ('Proton', 'Saga'), ('Proton', 'Satria'), ('Proton', 'Suprima'), ('Proton', 'X50'), ('Proton', 'X70'), ('Proton', 'X90'),
  ('Puch', '230 GE'), ('Puch', 'G320'),
  ('Ravon', 'R2'), ('Ravon', 'R4'),
  ('Reliant', 'Kitten'), ('Reliant', 'Rebel'), ('Reliant', 'Regal'), ('Reliant', 'Robin'), ('Reliant', 'Scimitar'), ('Reliant', 'Scimitar SS1'), ('Reliant', 'Supervan'),
  ('Renault', '11'), ('Renault', '14'), ('Renault', '19'), ('Renault', '20'), ('Renault', '21'), ('Renault', '25'), ('Renault', '30'), ('Renault', '4'), ('Renault', '6'), ('Renault', '9'), ('Renault', 'Alpine'), ('Renault', 'Arkana'), ('Renault', 'Austral'), ('Renault', 'Avantime'), ('Renault', 'Captur'), ('Renault', 'Clio'), ('Renault', 'Clio RS'), ('Renault', 'Duster'), ('Renault', 'Espace'), ('Renault', 'Floride'), ('Renault', 'Fluence'), ('Renault', 'GTA'), ('Renault', 'Kadjar'), ('Renault', 'Koleos'), ('Renault', 'Laguna'), ('Renault', 'Latitude'), ('Renault', 'Logan'), ('Renault', 'Megane'), ('Renault', 'Megane RS'), ('Renault', 'Modus'), ('Renault', 'Rafale'), ('Renault', 'Rodeo'), ('Renault', 'Safrane'), ('Renault', 'Sandero'), ('Renault', 'Sandero Stepway'), ('Renault', 'Scenic'), ('Renault', 'Spider'), ('Renault', 'Symbioz'), ('Renault', 'Symbol'), ('Renault', 'Talisman'), ('Renault', 'Thalia'), ('Renault', 'Twingo'), ('Renault', 'Twizy'), ('Renault', 'Vel Satis'), ('Renault', 'Wind'), ('Renault', 'Zoe'),
  ('Riley', '1 1/2 Litre'), ('Riley', '1300'), ('Riley', 'Adelphi'), ('Riley', 'Brooklands'), ('Riley', 'Elf'), ('Riley', 'Falcon'), ('Riley', 'Gamecock'), ('Riley', 'Imp'), ('Riley', 'Kestrel'), ('Riley', 'Lynx'), ('Riley', 'Mentone'), ('Riley', 'Merlin'), ('Riley', 'Monaco'), ('Riley', 'Nine'), ('Riley', 'One-Point-Five'), ('Riley', 'Pathfinder'), ('Riley', 'R M A'), ('Riley', 'RMB'),
  ('Rover', '10'), ('Rover', '100'), ('Rover', '109'), ('Rover', '110'), ('Rover', '114'), ('Rover', '12'), ('Rover', '14'), ('Rover', '16'), ('Rover', '200'), ('Rover', '214'), ('Rover', '216'), ('Rover', '218'), ('Rover', '220'), ('Rover', '2200'), ('Rover', '2300'), ('Rover', '25'), ('Rover', '2600'), ('Rover', '3 Litre'), ('Rover', '3.5 Litre'), ('Rover', '400'), ('Rover', '414'), ('Rover', '416'), ('Rover', '420'), ('Rover', '45'), ('Rover', '60'), ('Rover', '600'), ('Rover', '618'), ('Rover', '620'), ('Rover', '75'), ('Rover', '80'), ('Rover', '800'), ('Rover', '820'), ('Rover', '825'), ('Rover', '827'), ('Rover', '90'), ('Rover', '95'), ('Rover', 'Metro'), ('Rover', 'P2'), ('Rover', 'P4'), ('Rover', 'Streetwise'), ('Rover', 'Vitesse'),
  ('Saab', '90'),
  ('Sachsenring', 'Trabant'),
  ('SEAT', '127'), ('SEAT', '600'), ('SEAT', '800'), ('SEAT', 'Alhambra'), ('SEAT', 'Altea'), ('SEAT', 'Arona'), ('SEAT', 'Arosa'), ('SEAT', 'Ateca'), ('SEAT', 'Cordoba'), ('SEAT', 'Exeo'), ('SEAT', 'Ibiza'), ('SEAT', 'Ibiza Cupra'), ('SEAT', 'Leon'), ('SEAT', 'Leon Cupra'), ('SEAT', 'Malaga'), ('SEAT', 'Marbella'), ('SEAT', 'Mii'), ('SEAT', 'Tarraco'), ('SEAT', 'Toledo'),
  ('Shineray', 'EX5'),
  ('Simca', '1000'), ('Simca', '1000 LS'), ('Simca', '1100'), ('Simca', '1200'), ('Simca', '1300'), ('Simca', '1301'), ('Simca', '1500'), ('Simca', '1501'), ('Simca', 'Ariane'), ('Simca', 'Aronde'), ('Simca', 'Chambord'), ('Simca', 'Etoile'), ('Simca', 'Vedette'), ('Simca', 'Vedette Beaulieu'),
  ('Singer', '1500'), ('Singer', 'Bantam'), ('Singer', 'Chamois'), ('Singer', 'Gazelle'), ('Singer', 'Hunter'), ('Singer', 'Junior'), ('Singer', 'Le Mans'), ('Singer', 'Nine'), ('Singer', 'Roadster'), ('Singer', 'SM1500'), ('Singer', 'Sport'), ('Singer', 'Vogue'),
  ('Skywell', 'BE11'), ('Skywell', 'ET5'),
  ('Skyworth', 'K'),
  ('Smart', '#1'), ('Smart', '#3'), ('Smart', '#5'), ('Smart', 'Crossblade'), ('Smart', 'EQ Forfour'), ('Smart', 'Forfour'), ('Smart', 'Forfour Brabus'), ('Smart', 'Roadster'), ('Smart', 'Roadster Brabus'), ('Smart', 'Roadster-Coupe'),
  ('Spartan', 'Sports'),
  ('SsangYong', 'Actyon'), ('SsangYong', 'G4 Rexton'), ('SsangYong', 'Korando'), ('SsangYong', 'Korando E-Motion'), ('SsangYong', 'Kyron'), ('SsangYong', 'Musso'), ('SsangYong', 'Rexton'), ('SsangYong', 'Rodius'), ('SsangYong', 'Tivoli'), ('SsangYong', 'Torres'), ('SsangYong', 'XLV'),
  ('Standard', '10'), ('Standard', 'Eight'), ('Standard', 'Flying 12'), ('Standard', 'Flying Eight'), ('Standard', 'Little 9'), ('Standard', 'Ten'), ('Standard', 'Vanguard'),
  ('Steyr-Puch', '500 DL'),
  ('Stuart Taylor', 'Loco Blade'),
  ('Subaru', 'E-Outback'), ('Subaru', 'Exiga'), ('Subaru', 'Leone'), ('Subaru', 'Levorg'), ('Subaru', 'R2'), ('Subaru', 'Trezia'), ('Subaru', 'Vivio'),
  ('Sunbeam', 'Hunter'), ('Sunbeam', 'Imp Sport'), ('Sunbeam', 'Sceptre'), ('Sunbeam', 'Stiletto'), ('Sunbeam', 'Talbot 90'), ('Sunbeam', 'Vogue'),
  ('Suzuki', 'Across'), ('Suzuki', 'Alto'), ('Suzuki', 'Baleno'), ('Suzuki', 'Celerio'), ('Suzuki', 'Ciaz'), ('Suzuki', 'E Vitara'), ('Suzuki', 'Escudo'), ('Suzuki', 'Fronte'), ('Suzuki', 'Fronx'), ('Suzuki', 'Hustler'), ('Suzuki', 'Ignis'), ('Suzuki', 'Jimny Sierra'), ('Suzuki', 'Kei'), ('Suzuki', 'Liana'), ('Suzuki', 'LJ80'), ('Suzuki', 'S-Cross'), ('Suzuki', 'SJ410'), ('Suzuki', 'SJ413'), ('Suzuki', 'Solio'), ('Suzuki', 'Spacia'), ('Suzuki', 'Splash'), ('Suzuki', 'Super Carry'), ('Suzuki', 'Swace'), ('Suzuki', 'Swift Sport'), ('Suzuki', 'SX4 S-Cross'), ('Suzuki', 'Wagon R'), ('Suzuki', 'Xbee'),
  ('Swallow', 'Doretti'),
  ('SWM', 'G01F'), ('SWM', 'G03F'),
  ('Sylva', 'Striker'),
  ('Talbot', '105'), ('Talbot', '1510'), ('Talbot', '90'), ('Talbot', 'Alpine'), ('Talbot', 'Horizon'), ('Talbot', 'Samba'), ('Talbot', 'Solara'), ('Talbot', 'Sunbeam'), ('Talbot', 'Sunbeam Lotus'), ('Talbot', 'Tagora'),
  ('Tata', 'Safari'),
  ('Think', 'City'),
  ('Tiger', 'Six'),
  ('Togg', 'T10X'),
  ('Toyota', '1000'), ('Toyota', 'Allex'), ('Toyota', 'Allion'), ('Toyota', 'Alphard'), ('Toyota', 'Altezza RS200'), ('Toyota', 'Aqua'), ('Toyota', 'Aurion'), ('Toyota', 'Auris'), ('Toyota', 'Avensis'), ('Toyota', 'Aygo'), ('Toyota', 'Aygo X'), ('Toyota', 'bB'), ('Toyota', 'Blade'), ('Toyota', 'Brevis'), ('Toyota', 'Carib'), ('Toyota', 'Carina'), ('Toyota', 'Carina E'), ('Toyota', 'Cavalier'), ('Toyota', 'Corolla Fielder'), ('Toyota', 'Corolla Rumion'), ('Toyota', 'Corsa'), ('Toyota', 'Crown Majesta'), ('Toyota', 'Curren'), ('Toyota', 'Dyna'), ('Toyota', 'Esquire'), ('Toyota', 'Estima'), ('Toyota', 'Fortuner'), ('Toyota', 'Fun Cargo'), ('Toyota', 'Glanza'), ('Toyota', 'GR Yaris'), ('Toyota', 'Granace'), ('Toyota', 'Grand Hiace'), ('Toyota', 'Granvia'), ('Toyota', 'GT86'), ('Toyota', 'Harrier'), ('Toyota', 'Innova'), ('Toyota', 'Innova Zenix'), ('Toyota', 'Ipsum'), ('Toyota', 'iQ'), ('Toyota', 'Isis'), ('Toyota', 'Ist'), ('Toyota', 'Kluger'), ('Toyota', 'Land Cruiser V8'), ('Toyota', 'Lite Ace'), ('Toyota', 'Mark X'), ('Toyota', 'Mega Cruiser'), ('Toyota', 'MR-S'), ('Toyota', 'Noah'), ('Toyota', 'Passo'), ('Toyota', 'Picnic'), ('Toyota', 'Platz'), ('Toyota', 'Porte'), ('Toyota', 'ProGres'), ('Toyota', 'Publica'), ('Toyota', 'Ractis'), ('Toyota', 'Raum'), ('Toyota', 'Roomy'), ('Toyota', 'Rumion'), ('Toyota', 'Runx'), ('Toyota', 'Rush'), ('Toyota', 'Sai'), ('Toyota', 'Sienta'), ('Toyota', 'Spacio'), ('Toyota', 'Spade'), ('Toyota', 'Tank'), ('Toyota', 'Townace'), ('Toyota', 'Urban Cruiser'), ('Toyota', 'Vanguard'), ('Toyota', 'Vellfire'), ('Toyota', 'Veloz'), ('Toyota', 'Verossa'), ('Toyota', 'Verso'), ('Toyota', 'Verso-S'), ('Toyota', 'Vios'), ('Toyota', 'Vista'), ('Toyota', 'Vitz'), ('Toyota', 'Voxy'), ('Toyota', 'WiLL'), ('Toyota', 'WiLL VS'), ('Toyota', 'Windom'), ('Toyota', 'Wish'), ('Toyota', 'Yaris Ativ'), ('Toyota', 'Yaris Cross'),
  ('Trabant', '601'), ('Trabant', '601 S'), ('Trabant', 'P50'), ('Trabant', 'P60'),
  ('Triumph', '1300'), ('Triumph', '1500'), ('Triumph', '2500'), ('Triumph', '2500 PI'), ('Triumph', '2500 S'), ('Triumph', '2500 Tc'), ('Triumph', 'Dolomite'), ('Triumph', 'Dolomite Sprint'), ('Triumph', 'Gloria'), ('Triumph', 'Herald 12/50'), ('Triumph', 'Herald 1200'), ('Triumph', 'Herald 13/60'), ('Triumph', 'Renown'), ('Triumph', 'Toledo'), ('Triumph', 'Vitesse'),
  ('TVR', 'Sagaris'), ('TVR', 'T350C'), ('TVR', 'Tamora'),
  ('UAZ', '2206'), ('UAZ', '3741'), ('UAZ', '3909'), ('UAZ', '3962'), ('UAZ', '452'), ('UAZ', '469'), ('UAZ', '469B'),
  ('Vanden Plas', '1500'), ('Vanden Plas', 'Princess'), ('Vanden Plas', 'Princess 4 Litre R'),
  ('Vauxhall', '10'), ('Vauxhall', '12'), ('Vauxhall', 'Adam'), ('Vauxhall', 'Agila'), ('Vauxhall', 'Ampera'), ('Vauxhall', 'Antara'), ('Vauxhall', 'Astra'), ('Vauxhall', 'Astra VXR'), ('Vauxhall', 'Calibra'), ('Vauxhall', 'Carlton'), ('Vauxhall', 'Cascada'), ('Vauxhall', 'Cavalier'), ('Vauxhall', 'Chevette'), ('Vauxhall', 'Corsa'), ('Vauxhall', 'Corsa VXR'), ('Vauxhall', 'Cresta'), ('Vauxhall', 'Crossland'), ('Vauxhall', 'Firenza'), ('Vauxhall', 'Frontera'), ('Vauxhall', 'Grandland'), ('Vauxhall', 'Insignia'), ('Vauxhall', 'Lotus Carlton'), ('Vauxhall', 'Magnum'), ('Vauxhall', 'Meriva'), ('Vauxhall', 'Mokka'), ('Vauxhall', 'Monaro'), ('Vauxhall', 'Nova'), ('Vauxhall', 'Omega'), ('Vauxhall', 'Royale'), ('Vauxhall', 'Signum'), ('Vauxhall', 'Tigra'), ('Vauxhall', 'Vectra'), ('Vauxhall', 'Velox'), ('Vauxhall', 'Ventora'), ('Vauxhall', 'Victor'), ('Vauxhall', 'Viscount'), ('Vauxhall', 'Viva'), ('Vauxhall', 'VX220'), ('Vauxhall', 'VX4/90'), ('Vauxhall', 'VXR8'), ('Vauxhall', 'Wyvern'), ('Vauxhall', 'Zafira'),
  ('Volga', 'M21'),
  ('Volkswagen', 'Amarok'), ('Volkswagen', 'Bora'), ('Volkswagen', 'California'), ('Volkswagen', 'Caravelle'), ('Volkswagen', 'Derby'), ('Volkswagen', 'E-Up !'), ('Volkswagen', 'Gol'), ('Volkswagen', 'Grand California'), ('Volkswagen', 'ID.3'), ('Volkswagen', 'ID.5'), ('Volkswagen', 'ID.6'), ('Volkswagen', 'ID.7'), ('Volkswagen', 'Iltis'), ('Volkswagen', 'K70'), ('Volkswagen', 'LT'), ('Volkswagen', 'Lupo'), ('Volkswagen', 'Polo'), ('Volkswagen', 'Santana'), ('Volkswagen', 'Sharan'), ('Volkswagen', 'T-Cross'), ('Volkswagen', 'T-Roc'), ('Volkswagen', 'Taigo'), ('Volkswagen', 'Tayron'), ('Volkswagen', 'Tiguan Allspace'), ('Volkswagen', 'Touran'), ('Volkswagen', 'Up'), ('Volkswagen', 'Vento'), ('Volkswagen', 'XL1'),
  ('Volvo', '340'), ('Volvo', '343'), ('Volvo', '345'), ('Volvo', '360'), ('Volvo', '440'), ('Volvo', '460'), ('Volvo', '480'), ('Volvo', '66'), ('Volvo', 'C202'), ('Volvo', 'C303'), ('Volvo', 'PV52'), ('Volvo', 'PV60'), ('Volvo', 'PV831'),
  ('Voyah', 'Courage'), ('Voyah', 'Free'),
  ('Wartburg', '353'), ('Wartburg', '353 W'),
  ('Westfield', 'SE'), ('Westfield', 'SEi'), ('Westfield', 'SEight'), ('Westfield', 'SEiW'), ('Westfield', 'Seven'),
  ('Wiesmann', 'MF3'), ('Wiesmann', 'MF4'),
  ('Wolseley', '1100'), ('Wolseley', '1300'), ('Wolseley', '1300 Mk'), ('Wolseley', '1500'), ('Wolseley', '2200'), ('Wolseley', 'Hornet'), ('Wolseley', 'Hornet Special'), ('Wolseley', 'Six'), ('Wolseley', 'Wasp'),
  ('Xev', 'Yoyo Pro'),
  ('Xiaomi', 'SU7 Max'),
  ('XPeng', 'G6'), ('XPeng', 'G9'), ('XPeng', 'P7'), ('XPeng', 'P7I'), ('XPeng', 'X9'),
  ('Zastava', '1100'), ('Zastava', '750'), ('Zastava', 'Yugo'),
  ('ZAZ', '968'), ('ZAZ', 'Forza'), ('ZAZ', 'Lanos'), ('ZAZ', 'Sens'), ('ZAZ', 'T13110'),
  ('Zeekr', '001'), ('Zeekr', '009'), ('Zeekr', '7GT'), ('Zeekr', '7X'), ('Zeekr', 'X'),
  ('Zenos', 'E10'),
  ('Škoda', '100'), ('Škoda', '105'), ('Škoda', '110'), ('Škoda', '1100'), ('Škoda', '1100 MB'), ('Škoda', '1102'), ('Škoda', '110R'), ('Škoda', '120'), ('Škoda', '1200'), ('Škoda', '1202'), ('Škoda', '130'), ('Škoda', '440'), ('Škoda', 'Citigo'), ('Škoda', 'Elroq'), ('Škoda', 'Enyaq'), ('Škoda', 'Epiq'), ('Škoda', 'Fabia'), ('Škoda', 'Fabia vRS'), ('Škoda', 'Favorit'), ('Škoda', 'Felicia'), ('Škoda', 'Forman'), ('Škoda', 'Kamiq'), ('Škoda', 'Karoq'), ('Škoda', 'Kodiaq'), ('Škoda', 'Octavia'), ('Škoda', 'Octavia vRS'), ('Škoda', 'Rapid'), ('Škoda', 'Roomster'), ('Škoda', 'Scala'), ('Škoda', 'Superb'), ('Škoda', 'Yeti')
) as s(make, model)
join public.catalog_makes m on lower(m.name) = lower(s.make)
where mo.make_id = m.id and lower(mo.name) = lower(s.model) and not mo.hidden;
-- ---------- end of catalogue seed ----------
