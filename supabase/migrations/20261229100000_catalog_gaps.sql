-- The list of cars, cleaned and filled in.
--
-- DRVN's list came from a government file and from VehiclesDB. Three things
-- were wrong with it. Cars people modify were missing (BMW 2002, Focus RS,
-- WRX STI, Pontiac Trans Am). About a thousand rows are not a car's name:
-- motorhome builders filed under Fiat and Ford, body codes, words such as
-- "Sport", and the same model spelled two ways. And some names are written
-- as nobody writes them ("Brz", "Nsx").
--
-- Adds one column, hidden: the picker leaves the row out. The row stays, so a
-- car or an address that already names it still does.
--
-- A performance model with its own badge and parts is a model of its own: a
-- part listed for a Focus is not shown as fitting a Focus RS. A seller whose
-- part fits both names both.
--
-- Then adds makes and models, other names people type, and fixes capitals.
-- A name is only ever changed to the same letters in other capitals, and
-- every match compares names without capitals
-- (supabase/tests/catalog_gaps_guard.sql). Deletes nothing.
--
-- On a new database the catalogue is empty until
-- scripts/import-vehiclesdb.mjs runs; it runs the seed below again after an
-- import, so an import never undoes what is written here.

alter table public.catalog_models
  add column hidden boolean not null default false;

comment on column public.catalog_models.hidden is
  'Not a name to choose a car by (a motorhome, a body code, a second spelling): the car picker leaves it out.';

-- ---------- catalogue seed ----------
-- 1. Makes and models that were missing.
insert into public.catalog_makes (name, source) values
  ('Autozam', 'drvn_curated'),
  ('Mitsuoka', 'drvn_curated'),
  ('Noble', 'drvn_curated'),
  ('Ariel', 'drvn_curated'),
  ('Wiesmann', 'drvn_curated'),
  ('BAC', 'drvn_curated'),
  ('Ultima', 'drvn_curated'),
  ('Matra', 'drvn_curated'),
  ('AC', 'drvn_curated')
on conflict (lower(name)) do nothing;

insert into public.catalog_models (make_id, name, source)
select m.id, s.model, 'drvn_curated'
from (values
  ('AC', 'Ace'), ('AC', 'Cobra'),
  ('Acura', 'Integra Type R'),
  ('Alfa Romeo', 'Giulia Quadrifoglio'), ('Alfa Romeo', 'Stelvio Quadrifoglio'), ('Alfa Romeo', '147 GTA'), ('Alfa Romeo', '156 GTA'),
  ('Ariel', 'Atom'), ('Ariel', 'Nomad'),
  ('Audi', 'TT RS'), ('Audi', 'Sport Quattro'),
  ('Autozam', 'AZ-1'), ('Autozam', 'AZ-3'),
  ('BAC', 'Mono'),
  ('BMW', '2002'), ('BMW', 'M1'), ('BMW', '1M'), ('BMW', 'Z3 M Coupe'), ('BMW', 'X3 M'), ('BMW', 'X5 M'), ('BMW', 'X6 M'), ('BMW', 'Z4 M'), ('BMW', 'M135i'), ('BMW', 'M235i'), ('BMW', 'M240i'), ('BMW', 'M340i'), ('BMW', 'M440i'), ('BMW', 'M550i'), ('BMW', '335i'), ('BMW', '135i'),
  ('Buick', 'Grand National'),
  ('Cadillac', 'CTS-V'), ('Cadillac', 'ATS-V'), ('Cadillac', 'CT5-V Blackwing'), ('Cadillac', 'CT4-V Blackwing'), ('Cadillac', 'CT5-V'), ('Cadillac', 'CT4-V'),
  ('Chevrolet', 'Camaro ZL1'), ('Chevrolet', 'Corvette Z06'), ('Chevrolet', 'Corvette ZR1'), ('Chevrolet', 'Cobalt SS'), ('Chevrolet', 'Silverado SS'), ('Chevrolet', 'Impala SS'), ('Chevrolet', 'Colorado ZR2'), ('Chevrolet', 'Silverado 2500'),
  ('Citroën', '2CV'),
  ('Dodge', 'Challenger Hellcat'), ('Dodge', 'Charger Hellcat'), ('Dodge', 'Caliber SRT-4'), ('Dodge', 'Ram TRX'), ('Dodge', 'Charger Daytona'),
  ('Donkervoort', 'D8'),
  ('Fiat', 'Coupe Turbo'), ('Fiat', 'Punto GT'), ('Fiat', 'Uno Turbo'),
  ('Ford', 'Focus RS'), ('Ford', 'Focus ST'), ('Ford', 'Fiesta ST'), ('Ford', 'Shelby GT350'), ('Ford', 'Shelby GT500'), ('Ford', 'F-150 Raptor'), ('Ford', 'Bronco Raptor'), ('Ford', 'Ranger Raptor'), ('Ford', 'SVT Cobra'), ('Ford', 'SVT Lightning'), ('Ford', 'Contour SVT'), ('Ford', 'F-350'), ('Ford', 'Transit'),
  ('Genesis', 'G70 3.3T'),
  ('Ginetta', 'G40'),
  ('GMC', 'Syclone'), ('GMC', 'Sierra 2500'),
  ('Holden', 'Commodore SS'), ('Holden', 'Ute'),
  ('Hyundai', 'Elantra N'), ('Hyundai', 'Veloster N'), ('Hyundai', 'i30 N'), ('Hyundai', 'i20 N'), ('Hyundai', 'Kona N'), ('Hyundai', 'Ioniq 5 N'), ('Hyundai', 'Elantra GT'),
  ('Infiniti', 'Q60 Red Sport'), ('Infiniti', 'Q50 Red Sport'),
  ('Jeep', 'Grand Cherokee SRT'), ('Jeep', 'Grand Cherokee Trackhawk'), ('Jeep', 'Wrangler Rubicon'),
  ('Kia', 'Forte GT'), ('Kia', 'Stinger GT'), ('Kia', 'EV6 GT'),
  ('Koenigsegg', 'Agera'), ('Koenigsegg', 'CCX'), ('Koenigsegg', 'Regera'), ('Koenigsegg', 'Jesko'),
  ('Lancia', '037'), ('Lancia', 'Delta S4'),
  ('Lexus', 'IS 300'), ('Lexus', 'IS 350'), ('Lexus', 'IS 500'), ('Lexus', 'GS 300'), ('Lexus', 'GS 400'), ('Lexus', 'SC 300'), ('Lexus', 'SC 400'),
  ('Matra', 'Bagheera'), ('Matra', 'Murena'),
  ('Mazda', 'Mazdaspeed3'), ('Mazda', 'Mazdaspeed6'), ('Mazda', 'Mazdaspeed Miata'),
  ('Mercedes-Benz', '190 E 2.3-16'), ('Mercedes-Benz', 'C63 AMG'), ('Mercedes-Benz', 'E63 AMG'), ('Mercedes-Benz', 'E55 AMG'), ('Mercedes-Benz', 'C43 AMG'), ('Mercedes-Benz', 'A45 AMG'), ('Mercedes-Benz', 'CLA45 AMG'), ('Mercedes-Benz', 'CLS63 AMG'), ('Mercedes-Benz', 'CLK63 AMG'), ('Mercedes-Benz', 'G63 AMG'), ('Mercedes-Benz', 'S63 AMG'), ('Mercedes-Benz', 'SL63 AMG'), ('Mercedes-Benz', 'Sprinter'), ('Mercedes-Benz', 'Vito'),
  ('Meyers Manx', 'Manx'),
  ('Mini', 'Cooper S'),
  ('Mitsubishi', 'Lancer Ralliart'), ('Mitsubishi', 'Eclipse GSX'),
  ('Mitsuoka', 'Viewt'), ('Mitsuoka', 'Orochi'),
  ('Morgan', '4/4'),
  ('Mosler', 'MT900'),
  ('Nissan', 'Pulsar GTI-R'), ('Nissan', 'Sentra SE-R'), ('Nissan', 'Juke Nismo'),
  ('Noble', 'M12'), ('Noble', 'M400'), ('Noble', 'M600'),
  ('Opel', 'Lotus Omega'), ('Opel', 'Corsa OPC'), ('Opel', 'Astra OPC'),
  ('Panoz', 'Esperante'),
  ('Peugeot', '205 GTI'), ('Peugeot', '206 RC'), ('Peugeot', '208 GTI'), ('Peugeot', '308 GTI'), ('Peugeot', '106 Rallye'), ('Peugeot', '306 GTI-6'),
  ('Pontiac', 'Trans Am'),
  ('Porsche', '959'), ('Porsche', 'Carrera GT'), ('Porsche', 'Cayman GT4'), ('Porsche', '911 GT3'), ('Porsche', '911 GT2'), ('Porsche', '911 Turbo'), ('Porsche', 'Boxster Spyder'),
  ('Ram', '1500 TRX'), ('Ram', '2500'), ('Ram', '3500'),
  ('Renault', 'Clio Williams'), ('Renault', 'Clio RS'), ('Renault', 'Megane RS'),
  ('Rimac', 'Nevera'),
  ('Ruf', 'CTR'), ('Ruf', 'RGT'),
  ('Saab', '9-3 Viggen'), ('Saab', '900 Turbo'),
  ('Saleen', 'S7'),
  ('SEAT', 'Leon Cupra'), ('SEAT', 'Ibiza Cupra'),
  ('Škoda', 'Octavia vRS'), ('Škoda', 'Fabia vRS'),
  ('Subaru', 'WRX STI'), ('Subaru', 'Impreza WRX'), ('Subaru', 'Impreza RS'),
  ('Suzuki', 'Swift GTI'),
  ('Tesla', 'Model S Plaid'), ('Tesla', 'Model 3 Performance'),
  ('Toyota', 'AE86'), ('Toyota', 'Mark II'), ('Toyota', 'Altezza RS200'),
  ('Ultima', 'GTR'), ('Ultima', 'RS'),
  ('Vauxhall', 'Lotus Carlton'), ('Vauxhall', 'Corsa VXR'), ('Vauxhall', 'Astra VXR'),
  ('Volkswagen', 'Type 2'), ('Volkswagen', 'Transporter'), ('Volkswagen', 'Amarok'), ('Volkswagen', 'Thing'),
  ('Volvo', 'V70 R'), ('Volvo', 'S60 R'), ('Volvo', '850 R'), ('Volvo', 'C30 R-Design'),
  ('Wiesmann', 'MF3'), ('Wiesmann', 'MF4')
) as s(make, model)
join public.catalog_makes m on lower(m.name) = lower(s.make)
on conflict (make_id, lower(name)) do nothing;

-- 2. Capitals only: the same letters, as the maker writes them.
update public.catalog_models mo
set name = s.model, updated_at = now()
from (values
  ('Acura', 'ADX'), ('Acura', 'ILX'), ('Acura', 'MDX'), ('Acura', 'MDX 2WD'), ('Acura', 'NSX'), ('Acura', 'RDX'), ('Acura', 'RL'), ('Acura', 'RLX'), ('Acura', 'RSX'), ('Acura', 'RSX Type S'), ('Acura', 'TL'), ('Acura', 'TLX'), ('Acura', 'TLX Type S'), ('Acura', 'TSX'), ('Acura', 'ZDX'),
  ('Alfa Romeo', 'MiTo'), ('Alfa Romeo', 'SZ'), ('Alfa Romeo', 'Giulia SS'), ('Alfa Romeo', 'Giulia TI'), ('Alfa Romeo', 'Giulietta TI'), ('Alfa Romeo', '1900 CSS'),
  ('AMC', 'AMX'),
  ('American', 'AMX'),
  ('Aston Martin', 'DBS'), ('Aston Martin', 'DBX'), ('Aston Martin', 'DBX S'),
  ('Cadillac', 'ATS'), ('Cadillac', 'BLS'), ('Cadillac', 'CTS'), ('Cadillac', 'DTS'), ('Cadillac', 'ELR'), ('Cadillac', 'SRX'), ('Cadillac', 'STS'), ('Cadillac', 'XLR'), ('Cadillac', 'XTS'), ('Cadillac', 'Escalade IQ'),
  ('Chevrolet', 'SSR'), ('Chevrolet', 'Bolt EUV'),
  ('Chrysler', 'LHS'), ('Chrysler', 'TC'), ('Chrysler', 'PT Cruiser'),
  ('Citroën', 'AX'), ('Citroën', 'XM'), ('Citroën', 'GSA'), ('Citroën', 'LNA'),
  ('Dodge', 'SRT-4'), ('Dodge', 'Ram SRT-10'), ('Dodge', 'St.Regis'),
  ('Ford', 'EXP'),
  ('GMC', 'Envoy XUV'), ('GMC', 'Envoy SLT'),
  ('Honda', 'NSX'), ('Honda', 'WR-V'), ('Honda', 'Civic SiR'),
  ('Hyundai', 'Santa Fe'), ('Hyundai', 'Grand Santa Fe'), ('Hyundai', 'iLoad'), ('Hyundai', 'iMax'), ('Hyundai', 'Grand i10'),
  ('Isuzu', 'MU'), ('Isuzu', 'MU-X'), ('Isuzu', 'VehiCROSS'),
  ('Jaguar', 'XE'), ('Jaguar', 'XFR'), ('Jaguar', 'XJ'), ('Jaguar', 'XJR'), ('Jaguar', 'XJR-S'), ('Jaguar', 'XK'), ('Jaguar', 'XKR'), ('Jaguar', 'XKR-S'), ('Jaguar', 'SS'),
  ('Jeep', 'MB'), ('Jeep', 'GPW'),
  ('Jensen', 'FF'),
  ('Lamborghini', 'Aventador SVJ'), ('Lamborghini', 'Huracan STO'), ('Lamborghini', 'Huracan EVO'), ('Lamborghini', 'Huracan EVO Spyder'), ('Lamborghini', 'LM 002'), ('Lamborghini', 'Urus SE'),
  ('Lancia', 'Delta HF Integrale'), ('Lancia', 'Delta HF Turbo'), ('Lancia', 'HPE'),
  ('Lincoln', 'MKC'), ('Lincoln', 'MKS'), ('Lincoln', 'MKT'), ('Lincoln', 'MKX'), ('Lincoln', 'MKZ'), ('Lincoln', 'Mark LT'), ('Lincoln', 'KB'),
  ('Lotus', 'Elan SE'), ('Lotus', 'Elan SE Turbo'), ('Lotus', 'Emira Turbo SE'),
  ('McLaren', 'GTS'),
  ('Mercedes-Benz', 'CL'), ('Mercedes-Benz', 'CLC'), ('Mercedes-Benz', 'SLR'), ('Mercedes-Benz', 'SLS'), ('Mercedes-Benz', 'EQT'),
  ('Mini', 'JCW'), ('Mini', 'JCW E'),
  ('Plymouth', 'GTX'),
  ('Polaris', 'RZR Pro R'),
  ('Pontiac', 'GTO'),
  ('Renault', 'GTA'),
  ('Riley', 'RMB'),
  ('Scion', 'FR-S'), ('Scion', 'iA'), ('Scion', 'iM'), ('Scion', 'tC'), ('Scion', 'xA'), ('Scion', 'xB'),
  ('SsangYong', 'XLV'),
  ('Subaru', 'BRZ'), ('Subaru', 'SVX'), ('Subaru', 'WRX'), ('Subaru', 'XT'), ('Subaru', 'XV'),
  ('Toyota', 'GR Corolla'), ('Toyota', 'GR Supra'), ('Toyota', 'GR Yaris'), ('Toyota', 'FJ Cruiser'), ('Toyota', 'MR-S'), ('Toyota', 'bB'), ('Toyota', 'ProGres'), ('Toyota', 'bZ'), ('Toyota', 'bZ Woodland'), ('Toyota', 'WiLL'), ('Toyota', 'WiLL VS'),
  ('Volkswagen', 'ID. Buzz'), ('Volkswagen', 'LT'),
  ('Westfield', 'SE'), ('Westfield', 'SEi'), ('Westfield', 'SEight'), ('Westfield', 'SEiW')
) as s(make, model)
join public.catalog_makes m on lower(m.name) = lower(s.make)
where mo.make_id = m.id and lower(mo.name) = lower(s.model) and mo.name <> s.model;

update public.catalog_makes m
set name = s.make, updated_at = now()
from (values ('SRT'), ('MCC')) as s(make)
where lower(m.name) = lower(s.make) and m.name <> s.make;

-- 3. Other names people type. Added to the ones a model has, never taking one away.
update public.catalog_models mo
set aliases = array(select a from unnest(coalesce(mo.aliases, '{}') || s.names) with ordinality as u(a, n) group by a order by min(n)), updated_at = now()
from (values
  ('Audi', 'RS2', array['RS2 Avant']), ('Audi', 'RS6', array['RS6 Avant']), ('Audi', 'RS4', array['RS4 Avant']), ('Audi', 'Allroad', array['A4 Allroad', 'A6 Allroad']), ('Audi', 'Quattro', array['Ur-Quattro']),
  ('Austin', 'Healey', array['Healy']),
  ('BMW', '1M', array['1M Coupe', '1 Series M Coupe']), ('BMW', 'Z3 M Coupe', array['M Coupe', 'Clownshoe']), ('BMW', '3 Series', array['E30', 'E36', 'E46', 'E90', 'F30', 'G20']), ('BMW', 'M3', array['E30 M3', 'E36 M3', 'E46 M3', 'E92 M3', 'F80', 'G80']), ('BMW', '5 Series', array['E34', 'E39', 'E60', 'F10']),
  ('Buick', 'Grand National', array['GNX', 'Regal Grand National']),
  ('Chevrolet', 'Camaro', array['Z28']), ('Chevrolet', 'C-10', array['C10']), ('Chevrolet', 'Silverado', array['Chevy Silverado']),
  ('Citroën', '2CV', array['Deux Chevaux']),
  ('De Lorean', 'Dmc 12', array['DeLorean', 'DMC-12']),
  ('Dodge', 'Srt-4', array['Neon SRT-4', 'SRT4']), ('Dodge', 'Challenger Hellcat', array['Challenger SRT Hellcat']), ('Dodge', 'Charger Hellcat', array['Charger SRT Hellcat']), ('Dodge', 'Viper', array['SRT Viper']),
  ('Ford', 'Shelby GT350', array['Mustang Shelby GT350']), ('Ford', 'Shelby GT500', array['Mustang Shelby GT500']), ('Ford', 'F-150 Raptor', array['Raptor']), ('Ford', 'SVT Cobra', array['Mustang SVT Cobra']), ('Ford', 'Escort Cosworth', array['Escort RS Cosworth']), ('Ford', 'Sierra Cosworth', array['Sierra RS Cosworth']), ('Ford', 'Crown Victoria', array['Crown Vic', 'P71']),
  ('Honda', 'CR-X', array['CRX']), ('Honda', 'Del Sol', array['CR-X Del Sol', 'Civic Del Sol']), ('Honda', 'Civic Type R', array['CTR', 'FK8', 'FL5', 'EK9']), ('Honda', 'S2000', array['AP1', 'AP2', 'S2K']),
  ('Infiniti', 'G35', array['V35']), ('Infiniti', 'G37', array['V36']),
  ('Jaguar', 'MK2', array['Mark 2', 'Mk2', 'Mkii']), ('Jaguar', 'XJ-S', array['XJS']),
  ('Jeep', 'Grand Cherokee SRT', array['Grand Cherokee SRT8']),
  ('Jensen', 'Interceptor', array['Intercepter']),
  ('Lancia', '037', array['Rally 037']),
  ('Land Rover', 'Defender', array['Defender 90', 'Defender 110']),
  ('Lexus', 'IS 300', array['IS300']), ('Lexus', 'IS 350', array['IS350']), ('Lexus', 'IS 500', array['IS500']), ('Lexus', 'GS 300', array['GS300']), ('Lexus', 'GS 400', array['GS400']), ('Lexus', 'SC 300', array['SC300']), ('Lexus', 'SC 400', array['SC400']),
  ('Lincoln', 'Navigator', array['Navicator']),
  ('Mazda', 'Mazdaspeed3', array['Mazda3 MPS', 'MS3']), ('Mazda', 'Mazdaspeed6', array['Mazda6 MPS', 'MS6']), ('Mazda', 'MX-5', array['Miata', 'MX-5 Miata']), ('Mazda', 'RX-7', array['FD', 'FC', 'FD3S']),
  ('Mercedes-Benz', '190 E 2.3-16', array['190E Cosworth', '190 E Cosworth']), ('Mercedes-Benz', 'C63 AMG', array['C63']), ('Mercedes-Benz', 'E63 AMG', array['E63']), ('Mercedes-Benz', 'E55 AMG', array['E55']), ('Mercedes-Benz', 'C43 AMG', array['C43']), ('Mercedes-Benz', 'A45 AMG', array['A45']), ('Mercedes-Benz', 'CLA45 AMG', array['CLA45']), ('Mercedes-Benz', 'CLS63 AMG', array['CLS63']), ('Mercedes-Benz', 'CLK63 AMG', array['CLK63']), ('Mercedes-Benz', 'G63 AMG', array['G63']), ('Mercedes-Benz', 'S63 AMG', array['S63']), ('Mercedes-Benz', 'SL63 AMG', array['SL63']), ('Mercedes-Benz', '500 E', array['500E', 'E500 W124']), ('Mercedes-Benz', '190 E', array['190E']), ('Mercedes-Benz', 'Sls', array['SLS AMG']),
  ('Mercury', 'Cougar', array['Gougar']),
  ('Mini', 'Jcw', array['John Cooper Works']),
  ('Mitsubishi', 'Lancer Evolution', array['Evo', 'Lancer Evo']),
  ('Nissan', 'Sentra SE-R', array['Spec V']), ('Nissan', 'Skyline GT R', array['Skyline GT-R', 'GT-R R34']), ('Nissan', '350 Z', array['350Z']), ('Nissan', '240SX', array['S13', 'S14']), ('Nissan', 'Silvia', array['S15']),
  ('Oldsmobile', 'Cutlass', array['Cutlas']), ('Oldsmobile', 'Toronado', array['Tornado']), ('Oldsmobile', '88', array['Eighty-Eight']), ('Oldsmobile', '98', array['Ninety-Eight']),
  ('Peugeot', '206 RC', array['206 GTI']),
  ('Plymouth', 'Barracuda', array['Baracuda']), ('Plymouth', 'Satellite', array['Satelite']),
  ('Pontiac', 'Trans Am', array['Firebird Trans Am']), ('Pontiac', 'Fire Bird', array['Firebird']),
  ('Porsche', '911', array['Carrera', '964', '993', '996', '997', '991', '992', '930']), ('Porsche', '718', array['718 Boxster', '718 Cayman']),
  ('Ram', '1500 TRX', array['TRX']),
  ('Renault', 'Clio RS', array['Clio Sport']), ('Renault', 'Megane RS', array['Megane Sport']),
  ('Ruf', 'CTR', array['Yellowbird']),
  ('Scion', 'Fr-S', array['FRS']),
  ('Škoda', 'Octavia vRS', array['Octavia RS']), ('Škoda', 'Fabia vRS', array['Fabia RS']),
  ('Subaru', 'WRX STI', array['STI', 'WRX STi', 'Impreza STI']), ('Subaru', 'Impreza RS', array['2.5RS']), ('Subaru', 'Svx', array['Alcyone SVX']), ('Subaru', 'Brz', array['ZD8', 'ZC6']),
  ('Toyota', 'AE86', array['Hachiroku', 'Corolla GT-S']), ('Toyota', '4-Runner', array['4Runner']), ('Toyota', '86', array['FT-86']), ('Toyota', 'Trueno', array['AE86 Trueno']), ('Toyota', 'MR2', array['MR-2', 'Spyder']), ('Toyota', 'Supra', array['MK4 Supra', 'A80']), ('Toyota', 'Gr Supra', array['A90 Supra', 'A90']),
  ('TVR', 'Chimaera', array['Chimera']),
  ('Volkswagen', 'Type 2', array['Bus', 'Kombi', 'Microbus', 'Transporter T2']), ('Volkswagen', 'Thing', array['Type 181']), ('Volkswagen', 'Golf GTI', array['Rabbit GTI']), ('Volkswagen', 'Jetta GLI', array['GLI']), ('Volkswagen', 'Beetle', array['Bug'])
) as s(make, model, names)
join public.catalog_makes m on lower(m.name) = lower(s.make)
where mo.make_id = m.id and lower(mo.name) = lower(s.model) and not coalesce(mo.aliases, '{}') @> s.names;

-- 4. Not a car's name: the picker leaves these out.
update public.catalog_models mo
set hidden = true, updated_at = now()
from (values
  ('Ahorn', 'Van 620'),
  ('Aion', 'Hyptec Ht 620 Premium'), ('Aion', 'Ut 420 Standard'), ('Aion', 'V 602 Luxury'),
  ('Alfa Romeo', 'Berlina'), ('Alfa Romeo', 'Junior'), ('Alfa Romeo', 'Sport Wagon'), ('Alfa Romeo', 'Giulia 1300 Ti'), ('Alfa Romeo', 'Giulia 1600'), ('Alfa Romeo', 'Giulia 1600 Spider'), ('Alfa Romeo', 'Giulia Super 1600'), ('Alfa Romeo', 'GT1300'), ('Alfa Romeo', '1600 Spider Junior'), ('Alfa Romeo', 'GTV 2000'), ('Alfa Romeo', 'Alfetta GTV 2000'), ('Alfa Romeo', 'Spider K6'), ('Alfa Romeo', 'Spider Veloce 2000'), ('Alfa Romeo', '1750 Berlina'), ('Alfa Romeo', '2000 Berlina'), ('Alfa Romeo', '2600 Spider'), ('Alfa Romeo', '2600 Sprint'),
  ('Alpina', 'B7 Biturbo Allrad'), ('Alpina', 'Bmw Alpina B3 3'), ('Alpina', 'Bmw Alpina B3 Biturbo'), ('Alpina', 'Bmw Alpina B3 GT'), ('Alpina', 'Bmw Alpina B3 Touring'), ('Alpina', 'Bmw Alpina D3 Biturbo'), ('Alpina', 'Bmw Alpina D3 Biturbo Touring Allrad'),
  ('Alvis', 'Speed 20 Sc'), ('Alvis', 'Sports'),
  ('AMC', 'Wrangler'), ('AMC', 'Javelin Sst'),
  ('Armstrong Siddeley', 'Saphire'),
  ('Aston Martin', 'Speedster'), ('Aston Martin', 'Zagato'),
  ('Audi', 'Ai'),
  ('Austin', '10 Hp'), ('Austin', '12 / 4 Ascot'), ('Austin', 'Ascot 12/4'), ('Austin', 'A-90'), ('Austin', 'Healy'), ('Austin', 'Jeep'), ('Austin', 'Rover Mini'), ('Austin', 'Sprite Mk'), ('Austin', 'Countryman'),
  ('Auto Union', 'Audi'), ('Auto Union', 'Audi 100'), ('Auto Union', 'Audi 100GL'), ('Auto Union', 'Audi 60'), ('Auto Union', 'Audi 80'), ('Auto Union', 'Dkw'),
  ('Bedford', 'Dormobile'),
  ('Bentley', '2-Axle-Rigid Body'), ('Bentley', 'Mark'), ('Bentley', 'Mark 6'), ('Bentley', 'Mk'), ('Bentley', 'S'), ('Bentley', 'Sports'), ('Bentley', 'T'), ('Bentley', 'Turbo'),
  ('Binz', 'E 250'), ('Binz', 'Huiskamp'),
  ('BMW', 'Active'), ('BMW', 'Cs'), ('BMW', 'Mini'), ('BMW', 'Mini Cooper'), ('BMW', 'Mini One'), ('BMW', 'One'), ('BMW', 'Cooper'), ('BMW', 'Cooper S'), ('BMW', 'Clubman Cooper'), ('BMW', 'John Cooper Works'),
  ('Bmw Alpina', 'B7'),
  ('Bravia', 'Swan'), ('Bravia', 'Swan 636'),
  ('Buick', '10'), ('Buick', '25'), ('Buick', '40'), ('Buick', '41'), ('Buick', '47'), ('Buick', '55'), ('Buick', 'Eight'), ('Buick', 'Sport'), ('Buick', 'Superior'), ('Buick', 'Tourer'), ('Buick', 'Phaeton'),
  ('Bürstner Gmbh', 'BC6003'),
  ('BYD', 'Sealion'), ('BYD', 'Sea Lion 07'), ('BYD', 'Yuan'), ('BYD', 'E6H'), ('BYD', 'E6Y'),
  ('Cadillac', '30'), ('Cadillac', '452'), ('Cadillac', 'Club'), ('Cadillac', 'Commercial Chassis'), ('Cadillac', 'E'), ('Cadillac', 'Hearse'), ('Cadillac', 'Limousine'), ('Cadillac', 'Model K'), ('Cadillac', 'Sd'), ('Cadillac', 'Special'), ('Cadillac', 'Standard'), ('Cadillac', 'Suburban'), ('Cadillac', 'La Salle'),
  ('Campereve', 'Magellan'),
  ('Carbodies', 'Taxi/ Hirecar'),
  ('Caterham Cars Ltd', 'Seven S3'), ('Caterham Cars Ltd', 'Seven Sv'),
  ('Chery', 'Tiggo'),
  ('Chevrolet', '1934'), ('Chevrolet', '2DR'), ('Chevrolet', '350'), ('Chevrolet', '4 D'), ('Chevrolet', '490'), ('Chevrolet', '4X4'), ('Chevrolet', 'Alero'), ('Chevrolet', 'Business'), ('Chevrolet', 'Cargo Van'), ('Chevrolet', 'Chevy'), ('Chevrolet', 'Coach'), ('Chevrolet', 'Eagle'), ('Chevrolet', 'Explorer'), ('Chevrolet', 'Explorer Van'), ('Chevrolet', 'G1500'), ('Chevrolet', 'G20'), ('Chevrolet', 'GMC Jimmy'), ('Chevrolet', 'GMC Safari'), ('Chevrolet', 'Impala Caprice'), ('Chevrolet', 'International'), ('Chevrolet', 'Lumina/Monte Carlo'), ('Chevrolet', 'M200'), ('Chevrolet', 'M300'), ('Chevrolet', 'Phaeton'), ('Chevrolet', 'Pick Up'), ('Chevrolet', 'Special'), ('Chevrolet', 'Sport'), ('Chevrolet', 'Sports'), ('Chevrolet', 'Standard'), ('Chevrolet', 'Starcraft'), ('Chevrolet', 'Super'), ('Chevrolet', 'Superior'), ('Chevrolet', 'Sw'), ('Chevrolet', 'Tourer'), ('Chevrolet', 'Touring'), ('Chevrolet', 'Truck'), ('Chevrolet', 'Two'), ('Chevrolet', 'Two-Ten'), ('Chevrolet', 'Universal'), ('Chevrolet', 'Van CG21305'), ('Chevrolet', 'Van 1500'), ('Chevrolet', 'Step Side'), ('Chevrolet', 'Independence'), ('Chevrolet', 'National'), ('Chevrolet', 'Confederate'), ('Chevrolet', 'Capitol'), ('Chevrolet', 'S10 Pickup'), ('Chevrolet', 'Delivery'), ('Chevrolet', 'Classic'),
  ('Chevrolet GMC', 'Camaro'), ('Chevrolet GMC', 'Corvette'),
  ('Chrysler', '65'), ('Chrysler', '66'), ('Chrysler', '70'), ('Chrysler', '72'), ('Chrysler', '75'), ('Chrysler', 'Ch'), ('Chrysler', 'Cj'), ('Chrysler', 'Cm'), ('Chrysler', 'Cherokee'), ('Chrysler', 'De Soto'), ('Chrysler', 'Dodge'), ('Chrysler', 'Dodge Charger'), ('Chrysler', 'Grand Cherokee'), ('Chrysler', 'Jeep'), ('Chrysler', 'Jeep Grand Cherokee'), ('Chrysler', 'Plymouth'), ('Chrysler', 'Six'), ('Chrysler', 'GS'), ('Chrysler', 'G70'), ('Chrysler', 'Regal'), ('Chrysler', '300C SRT8'), ('Chrysler', 'Charger'), ('Chrysler', 'Sunbeam'), ('Chrysler', 'Hunter'), ('Chrysler', 'Alpine'), ('Chrysler', 'New Yorker Lhs'), ('Chrysler', 'Viper'),
  ('Citroën', '11 Bl Sport'), ('Citroën', '11-Legere'), ('Citroën', '1D19'), ('Citroën', '280 L'), ('Citroën', 'Adria'), ('Citroën', 'Az A2'), ('Citroën', 'Berlingoátalla M Blueh'), ('Citroën', 'Burstner'), ('Citroën', 'Burton'), ('Citroën', 'C'), ('Citroën', 'Challenger'), ('Citroën', 'Clever'), ('Citroën', 'Dethleffs'), ('Citroën', 'Dsfd'), ('Citroën', 'Familiale'), ('Citroën', 'Giottiline'), ('Citroën', 'H'), ('Citroën', 'I D'), ('Citroën', 'Id-19P'), ('Citroën', 'Light 15'), ('Citroën', 'Possl'), ('Citroën', 'Welcome'), ('Citroën', 'Az 2CV'), ('Citroën', 'Azu 2CV'), ('Citroën', '15'), ('Citroën', '11B'), ('Citroën', '11BL'), ('Citroën', '11C'), ('Citroën', '15 Six'), ('Citroën', 'B14G'),
  ('Daihatsu', 'Charade Cg'), ('Daihatsu', 'Charade Cs'), ('Daihatsu', 'Charade Xte'), ('Daihatsu', 'Feroza Dx'),
  ('Daimler', '2 1/2 Litre'), ('Daimler', '25'), ('Daimler', '104'), ('Daimler', 'D Six'), ('Daimler', 'Dingo'), ('Daimler', 'Double Six Auto'), ('Daimler', 'Double Six Series'), ('Daimler', 'E20'), ('Daimler', 'Ferret'), ('Daimler', 'Limousine'), ('Daimler', 'MK2'), ('Daimler', 'Mkii'), ('Daimler', 'Century MK2'), ('Daimler', 'Six'), ('Daimler', 'Sovereign 4'), ('Daimler', 'Special'), ('Daimler', 'Super 8'), ('Daimler', 'Xj'),
  ('Datsun', '1200 De Luxe'), ('Datsun', '120Y Wagon'), ('Datsun', '1600 De Luxe'), ('Datsun', '180B Wagon'), ('Datsun', '240'), ('Datsun', '240 Z Sport'), ('Datsun', '2400'), ('Datsun', '260'), ('Datsun', '280'), ('Datsun', 'Bluebird 1200'), ('Datsun', 'Coupe 1200'),
  ('De Lorean', 'Dmc'),
  ('De Soto', '1937'), ('De Soto', 'CF'), ('De Soto', 'Luxe'), ('De Soto', 'S 3'), ('De Soto', 'Soto'), ('De Soto', 'Powerflite'),
  ('Deepal', 'S05 Max'),
  ('Delage', 'Dm'),
  ('Dodge', 'Business'), ('Dodge', 'Command'), ('Dodge', 'Custom'), ('Dodge', 'D.r'), ('Dodge', 'Deluxe'), ('Dodge', 'Du'), ('Dodge', 'Four'), ('Dodge', 'Sierra'), ('Dodge', 'Tourer'), ('Dodge', 'Touring'), ('Dodge', 'Victory Six'), ('Dodge', 'Wc'), ('Dodge', 'Ram Van Wagon'), ('Dodge', 'Standard Six'), ('Dodge', 'Coronet Royal Lancer'), ('Dodge', 'D11'), ('Dodge', 'D2'), ('Dodge', 'D22'),
  ('Dodge Brothers', 'Touring'),
  ('Essex', 'Super 6'),
  ('Ferrari', '250 GT/E'), ('Ferrari', '296 Speciale A'), ('Ferrari', '355'), ('Ferrari', '365GT'), ('Ferrari', '456 GT/Gta'), ('Ferrari', 'F355 Berlinetta/GTS'), ('Ferrari', 'F355/355 F1'), ('Ferrari', 'F 430 Spider'), ('Ferrari', 'Dino GT'), ('Ferrari', 'Dino 308 GT4'), ('Ferrari', 'Monza'), ('Ferrari', '812 Competizione A'),
  ('Fiat', '102'), ('Fiat', '220L'), ('Fiat', '230'), ('Fiat', '230 L'), ('Fiat', '250'), ('Fiat', '280'), ('Fiat', '290'), ('Fiat', '290L'), ('Fiat', '290NAJ'), ('Fiat', '640'), ('Fiat', '650'), ('Fiat', 'A 5421'), ('Fiat', 'A5880'), ('Fiat', 'A5881'), ('Fiat', 'Adria Mobil'), ('Fiat', 'Adria Twin'), ('Fiat', 'Adria Win'), ('Fiat', 'Adriatik'), ('Fiat', 'Arto'), ('Fiat', 'Auto-Roller'), ('Fiat', 'B 504'), ('Fiat', 'B 514'), ('Fiat', 'B 524'), ('Fiat', 'B544'), ('Fiat', 'B644'), ('Fiat', 'B654'), ('Fiat', 'Benimar'), ('Fiat', 'Berlinetta'), ('Fiat', 'Bertone'), ('Fiat', 'Burstner'), ('Fiat', 'Capron'), ('Fiat', 'Chausson'), ('Fiat', 'Chausson Welcome 95'), ('Fiat', 'Clever Vans'), ('Fiat', 'Coral'), ('Fiat', 'Cs 544K'), ('Fiat', 'Dethleffs'), ('Fiat', 'Deutsche Fiat'), ('Fiat', 'Elnagh'), ('Fiat', 'Elnagh P250'), ('Fiat', 'Eura Mobil'), ('Fiat', 'Eura Mobil Sport'), ('Fiat', 'Flair 6700'), ('Fiat', 'Flash'), ('Fiat', 'Ft'), ('Fiat', 'Globetrotter'), ('Fiat', 'Granduca Garage'), ('Fiat', 'Heku'), ('Fiat', 'Hobby 600'), ('Fiat', 'Hymer'), ('Fiat', 'Hymer B 584'), ('Fiat', 'Hymer B544'), ('Fiat', 'Hymer Camp 544'), ('Fiat', 'Joint'), ('Fiat', 'Knaus'), ('Fiat', 'Lancia Musa'), ('Fiat', 'Lancia Ypsilon'), ('Fiat', 'Liberty'), ('Fiat', 'Lmc Liberty'), ('Fiat', 'Lmc Liberty 6900I'), ('Fiat', 'M150'), ('Fiat', 'Mclouis'), ('Fiat', 'P006'), ('Fiat', 'P210'), ('Fiat', 'P700'), ('Fiat', 'P740GJ'), ('Fiat', 'R02/R08'), ('Fiat', 'R07'), ('Fiat', 'R47'), ('Fiat', 'Rapido'), ('Fiat', 'Rapido 709F'), ('Fiat', 'Rapido 9095DF'), ('Fiat', 'Rimor'), ('Fiat', 'Riviera GT'), ('Fiat', 'S6'), ('Fiat', 'Sea'), ('Fiat', 'Swift'), ('Fiat', 'T 615'), ('Fiat', 'T585'), ('Fiat', 'Trigano FI1'), ('Fiat', 'Weinsberg'), ('Fiat', 'Welcome'), ('Fiat', '600 E'),
  ('Fleetwood', 'Revolution'),
  ('Font Vendome', 'Autocamp'), ('Font Vendome', 'Rando Van'),
  ('Ford', '1300'), ('Ford', '150'), ('Ford', '18'), ('Ford', '1935'), ('Ford', '20 M'), ('Ford', '17 M'), ('Ford', '40'), ('Ford', '48'), ('Ford', '5 Window'), ('Ford', '500'), ('Ford', '55 Es'), ('Ford', '68'), ('Ford', '69A'), ('Ford', '78'), ('Ford', '91A'), ('Ford', 'A'), ('Ford', 'Aa'), ('Ford', 'ARF50P3'), ('Ford', 'B'), ('Ford', 'Benimar'), ('Ford', 'C'), ('Ford', 'Chausson'), ('Ford', 'Clenet'), ('Ford', 'Club'), ('Ford', 'Country'), ('Ford', 'Crown'), ('Ford', 'Deluxe V8'), ('Ford', 'Eddehs 120'), ('Ford', 'Eura Mobil'), ('Ford', 'Executive'), ('Ford', 'Flash'), ('Ford', 'Flash 03 M08'), ('Ford', 'Freedom'), ('Ford', 'Independence'), ('Ford', 'L T D'), ('Ford', 'Lincoln'), ('Ford', 'Lincoln Continental'), ('Ford', 'Lincoln Town Car'), ('Ford', 'Mb'), ('Ford', 'Mercury'), ('Ford', 'Mercury Cougar'), ('Ford', 'Grand Marquis'), ('Ford', 'Comet'), ('Ford', 'Model'), ('Ford', 'Navigator'), ('Ford', 'Nugget'), ('Ford', 'Panel Van'), ('Ford', 'Phaeton'), ('Ford', 'Pick-Up'), ('Ford', 'Rimor ARF54S3'), ('Ford', 'Roadstar'), ('Ford', 'SED07'), ('Ford', 'Sedan Tudor'), ('Ford', 'Special'), ('Ford', 'Speedster'), ('Ford', 'Sport'), ('Ford', 'Sports'), ('Ford', 'Tourer'), ('Ford', 'Touring'), ('Ford', 'Town'), ('Ford', 'Trigano'), ('Ford', 'TT'), ('Ford', 'Tudor A'), ('Ford', 'V-8'), ('Ford', 'Vendome'), ('Ford', 'Welcome'), ('Ford', 'Y'), ('Ford', 'Genesis'), ('Ford', '12M'), ('Ford', '15M'), ('Ford', '26M'), ('Ford', 'Custom'), ('Ford', 'Custom Line'), ('Ford', 'Fordson'), ('Ford', 'Elite'), ('Ford', 'XL'), ('Ford', 'Ltd Crown Victoria'),
  ('GAZ', 'M21'),
  ('Geo', 'Metro Lsi'),
  ('Gm Daewoo', 'Kalos'), ('Gm Daewoo', 'Lacetti'), ('Gm Daewoo', 'Matiz'),
  ('GMC', '1500'), ('GMC', 'Blazer'), ('GMC', 'Chevrolet-Camaro'), ('GMC', 'Hummer'), ('GMC', 'Hummer H3'), ('GMC', 'K2500 Sierra'), ('GMC', 'Palm Beach'), ('GMC', 'Pick-Up'), ('GMC', 'Sierra 15'), ('GMC', 'Vandura 35'), ('GMC', 'Canyon AT4X Aev'), ('GMC', 'Canyon Crew Cab'), ('GMC', 'Safari Van'),
  ('Great Wall', 'Ora'), ('Great Wall', 'Tank'), ('Great Wall', 'Funky Cat'),
  ('Holden', 'Hsv'), ('Holden', 'Gts'),
  ('Honda', 'Accord 2'), ('Honda', 'Accord EX'), ('Honda', 'Accord LX'), ('Honda', 'Accord Dx'), ('Honda', 'Accord Sport'), ('Honda', 'Accord Sport/Touring'), ('Honda', 'Accord Touring'), ('Honda', 'Accord V6'), ('Honda', 'Accord Wagon'), ('Honda', 'Civic 3'), ('Honda', 'Civic 4'), ('Honda', 'Civic 4D'), ('Honda', 'Civic 5'), ('Honda', 'Civic EX'), ('Honda', 'Civic Hx'), ('Honda', 'Civic Wagon'), ('Honda', 'Civic Crx'), ('Honda', 'Civic Crx Esi'), ('Honda', 'Civic Del Sol'), ('Honda', 'Crx Del Sol'), ('Honda', 'Del Sol Si'), ('Honda', 'Cr'), ('Honda', 'Cr-V EX'), ('Honda', 'Cr-V Touring'), ('Honda', 'Coupe'), ('Honda', 'Acura'), ('Honda', 'E Advance'), ('Honda', 'Insight Touring'), ('Honda', 'Jazz Luxe'), ('Honda', 'Odyssey EX'), ('Honda', 'Odyssey EX-L'), ('Honda', 'Odyssey Touring'), ('Honda', 'Odyssey Absolute'), ('Honda', 'Prelude 2.0I'), ('Honda', 'Prelude EX'), ('Honda', 'Prologue EX'), ('Honda', 'S660 Beta'), ('Honda', 'Sports'), ('Honda', 'Stepwagon'), ('Honda', 'ZR-V Sport'), ('Honda', 'Aerodeck'), ('Honda', 'Civic 1.6VTI'),
  ('Infiniti', 'EX'), ('Infiniti', 'M'), ('Infiniti', 'G25X'), ('Infiniti', 'G35X'), ('Infiniti', 'G37X'), ('Infiniti', 'M35X'), ('Infiniti', 'M37X'), ('Infiniti', 'M45X'), ('Infiniti', 'M56X'), ('Infiniti', 'Q50S'),
  ('Isuzu', 'Bellet'), ('Isuzu', 'Crew Cab'), ('Isuzu', 'Ubs'),
  ('Jaguar', '24'), ('Jaguar', '340 Mk'), ('Jaguar', '340 Mkii'), ('Jaguar', '420 G'), ('Jaguar', 'Fp Rd'), ('Jaguar', 'Mark'), ('Jaguar', 'Mark 1'), ('Jaguar', 'Mark 10'), ('Jaguar', 'Mark 11'), ('Jaguar', 'Mark 7'), ('Jaguar', 'Mark 8'), ('Jaguar', 'Mark I'), ('Jaguar', 'Mark Ix'), ('Jaguar', 'Mark X'), ('Jaguar', 'Mk'), ('Jaguar', 'Mk 7 M'), ('Jaguar', 'Mk I'), ('Jaguar', 'Mk Ix'), ('Jaguar', 'Mk X'), ('Jaguar', 'MK11'), ('Jaguar', 'Mkii'), ('Jaguar', 'Mark 2'), ('Jaguar', 'S'), ('Jaguar', 'S-Type V6'), ('Jaguar', 'S-Type V8'), ('Jaguar', 'XJ42'), ('Jaguar', 'Vanden Plas'), ('Jaguar', 'Super V8'),
  ('Jeep', 'Cherokee Wagoneer'), ('Jeep', 'Cj'), ('Jeep', 'Cj 15'), ('Jeep', 'Laredo'), ('Jeep', 'Cherokee Sport'),
  ('Jensen', 'Healey'), ('Jensen', 'Healy'), ('Jensen', 'Intercepter'), ('Jensen', 'Interceptor 111'), ('Jensen', 'Interceptor Mk'), ('Jensen', 'Sp'),
  ('Julia Camper', 'Yosemite'),
  ('Kaiser', 'Jeep'), ('Kaiser', 'Special'),
  ('Kia Motors', 'Sorento'),
  ('Lada', '1200 S'), ('Lada', '1300 SL'), ('Lada', '1500 S'), ('Lada', 'Niva 1600'), ('Lada', 'Niva 2121'), ('Lada', 'Vaz 2101'),
  ('Lamborghini', '140 Gallardo'), ('Lamborghini', '147 Murcielago'),
  ('Lancia', 'Beta 2000 Spider'), ('Lancia', 'Coupe'), ('Lancia', 'Delta Hf'), ('Lancia', 'Delta Hf Intergrale'), ('Lancia', 'Delta Hf Integrale 16V'), ('Lancia', 'Delta Integrale'), ('Lancia', 'Fulvia 1.3S'), ('Lancia', 'Fulvia Sport 1'), ('Lancia', 'Gamma 2500'), ('Lancia', 'Volumex'), ('Lancia', 'Thema 6V'), ('Lancia', 'Flaminia Sport'),
  ('Land Rover', '101'), ('Land Rover', '109'), ('Land Rover', '86'), ('Land Rover', '88'), ('Land Rover', 'Santana 88'), ('Land Rover', 'Series'), ('Land Rover', 'Series I'), ('Land Rover', 'Series I 80'), ('Land Rover', 'Series Iia'),
  ('Leyland', '1000'), ('Leyland', 'Clubman'), ('Leyland', 'Clubman 1100'), ('Leyland', 'MGB'), ('Leyland', 'Mini Mk'), ('Leyland', 'Moke'), ('Leyland', 'Range Rover'),
  ('Leyland Cars', 'Mini'),
  ('Lincoln', 'Continental Mk'), ('Lincoln', 'Continental Town'), ('Lincoln', 'Excalibur'), ('Lincoln', 'Mark'), ('Lincoln', 'Mkt Livery'), ('Lincoln', 'Navicator'), ('Lincoln', 'Premier'), ('Lincoln', 'Town'), ('Lincoln', 'Town Car Auto'), ('Lincoln', 'Town Car Cartier'), ('Lincoln', 'Town Car Ffv'), ('Lincoln', 'Town Car Signature'), ('Lincoln', 'Navigator L'), ('Lincoln', 'Continental Town Car'),
  ('Lotus', 'Exige S Auto'), ('Lotus', 'S4'), ('Lotus', 'Super 7'), ('Lotus', 'Super Seven'), ('Lotus', 'Turbo Esprit'), ('Lotus', 'MK7'), ('Lotus', 'Elan + 2 S130'),
  ('Maserati', 'Coupe Gransport'),
  ('Mazda', 'B3000 Ffv'), ('Mazda', 'Xedos'),
  ('Mcc', 'Smart'),
  ('McLaren', 'MP4'),
  ('Mercedes-Benz', '1045 Turismo Funerario'), ('Mercedes-Benz', '108'), ('Mercedes-Benz', '108 D'), ('Mercedes-Benz', '109 D'), ('Mercedes-Benz', '110'), ('Mercedes-Benz', '110 D'), ('Mercedes-Benz', '111'), ('Mercedes-Benz', '1113'), ('Mercedes-Benz', '112'), ('Mercedes-Benz', '113'), ('Mercedes-Benz', '116'), ('Mercedes-Benz', '120'), ('Mercedes-Benz', '123'), ('Mercedes-Benz', '123 C'), ('Mercedes-Benz', '123 D'), ('Mercedes-Benz', '123 T'), ('Mercedes-Benz', '124'), ('Mercedes-Benz', '124 C'), ('Mercedes-Benz', '124 T'), ('Mercedes-Benz', '126 C'), ('Mercedes-Benz', '140'), ('Mercedes-Benz', '163'), ('Mercedes-Benz', '164'), ('Mercedes-Benz', '201'), ('Mercedes-Benz', '202'), ('Mercedes-Benz', '203'), ('Mercedes-Benz', '203 K'), ('Mercedes-Benz', '207'), ('Mercedes-Benz', '207 D'), ('Mercedes-Benz', '208'), ('Mercedes-Benz', '208 D'), ('Mercedes-Benz', '209 D'), ('Mercedes-Benz', '210'), ('Mercedes-Benz', '210 D'), ('Mercedes-Benz', '211'), ('Mercedes-Benz', '211 K'), ('Mercedes-Benz', '212'), ('Mercedes-Benz', '212 D'), ('Mercedes-Benz', '212 K AMG'), ('Mercedes-Benz', '213'), ('Mercedes-Benz', '216'), ('Mercedes-Benz', '307 D'), ('Mercedes-Benz', '308'), ('Mercedes-Benz', '308 D'), ('Mercedes-Benz', '309'), ('Mercedes-Benz', '309 D'), ('Mercedes-Benz', '310'), ('Mercedes-Benz', '310 D'), ('Mercedes-Benz', '310 D-Ka'), ('Mercedes-Benz', '311'), ('Mercedes-Benz', '312'), ('Mercedes-Benz', '312 D'), ('Mercedes-Benz', '313'), ('Mercedes-Benz', '315'), ('Mercedes-Benz', '316'), ('Mercedes-Benz', '316 NGT'), ('Mercedes-Benz', '318'), ('Mercedes-Benz', '319'), ('Mercedes-Benz', '408 D'), ('Mercedes-Benz', '410'), ('Mercedes-Benz', '410 D'), ('Mercedes-Benz', '410 KA'), ('Mercedes-Benz', '412 D'), ('Mercedes-Benz', '413'), ('Mercedes-Benz', '416'), ('Mercedes-Benz', '518'), ('Mercedes-Benz', '609 D'), ('Mercedes-Benz', '814 D'), ('Mercedes-Benz', '63 AMG'), ('Mercedes-Benz', '170 D'), ('Mercedes-Benz', '170 DA'), ('Mercedes-Benz', '170 DS'), ('Mercedes-Benz', '170 S'), ('Mercedes-Benz', '170 S-V'), ('Mercedes-Benz', '170 Sb'), ('Mercedes-Benz', '170 SD'), ('Mercedes-Benz', '170 V'), ('Mercedes-Benz', '170 VA'), ('Mercedes-Benz', '170 Vb'), ('Mercedes-Benz', '3000'), ('Mercedes-Benz', '240'), ('Mercedes-Benz', '290'), ('Mercedes-Benz', 'Adriatik'), ('Mercedes-Benz', 'Ambulance'), ('Mercedes-Benz', 'AMG'), ('Mercedes-Benz', 'Atego'), ('Mercedes-Benz', 'Benz'), ('Mercedes-Benz', 'Binz'), ('Mercedes-Benz', 'Bm'), ('Mercedes-Benz', 'Brabus'), ('Mercedes-Benz', 'Bravia'), ('Mercedes-Benz', 'Burstner'), ('Mercedes-Benz', 'Cabriolet'), ('Mercedes-Benz', 'Carthago'), ('Mercedes-Benz', 'Clase'), ('Mercedes-Benz', 'Classe'), ('Mercedes-Benz', 'Coupe'), ('Mercedes-Benz', 'D'), ('Mercedes-Benz', 'Daimler'), ('Mercedes-Benz', 'Daimlerchrysler'), ('Mercedes-Benz', 'Diesel'), ('Mercedes-Benz', 'Electric'), ('Mercedes-Benz', 'Elnagh'), ('Mercedes-Benz', 'Esterel'), ('Mercedes-Benz', 'Eura'), ('Mercedes-Benz', 'Explorateur'), ('Mercedes-Benz', 'Frankia'), ('Mercedes-Benz', 'Hymer'), ('Mercedes-Benz', 'Hymermobil'), ('Mercedes-Benz', 'Kompressor'), ('Mercedes-Benz', 'L'), ('Mercedes-Benz', 'La'), ('Mercedes-Benz', 'Liberty'), ('Mercedes-Benz', 'Lmc'), ('Mercedes-Benz', 'Lp'), ('Mercedes-Benz', 'Maybach'), ('Mercedes-Benz', 'Mb'), ('Mercedes-Benz', 'Mercedes'), ('Mercedes-Benz', 'O'), ('Mercedes-Benz', 'Rapido'), ('Mercedes-Benz', 'Rimor'), ('Mercedes-Benz', 'Rmb'), ('Mercedes-Benz', 'Roadster'), ('Mercedes-Benz', 'Sedan'), ('Mercedes-Benz', 'W'), ('Mercedes-Benz', '200 TE'), ('Mercedes-Benz', '220 CE'), ('Mercedes-Benz', '220 SE B/c'), ('Mercedes-Benz', '220 TE'), ('Mercedes-Benz', '230 TE'), ('Mercedes-Benz', '240 TD'), ('Mercedes-Benz', '245 G'), ('Mercedes-Benz', '250 T'), ('Mercedes-Benz', '250 TD'), ('Mercedes-Benz', '260'), ('Mercedes-Benz', '300 CE-24'), ('Mercedes-Benz', '300 E-24'), ('Mercedes-Benz', '300 TDT'), ('Mercedes-Benz', '300 TE-24'), ('Mercedes-Benz', '180 B'), ('Mercedes-Benz', '180 C'), ('Mercedes-Benz', '180 D'), ('Mercedes-Benz', '190 B'), ('Mercedes-Benz', '190 C'), ('Mercedes-Benz', '190 DC'), ('Mercedes-Benz', '220 A'), ('Mercedes-Benz', '220 D'), ('Mercedes-Benz', '220 Sb'), ('Mercedes-Benz', '300 B'), ('Mercedes-Benz', '300 C'),
  ('Mercury', 'Caliente'), ('Mercury', 'Custom'), ('Mercury', 'Eight'), ('Mercury', 'Gougar'), ('Mercury', 'Mont Clair'), ('Mercury', 'Monteclair'), ('Mercury', 'Capri Ghia'), ('Mercury', 'Comet Caliente'), ('Mercury', 'Cougar LS'), ('Mercury', 'Grand Marquis LS'), ('Mercury', 'Marquis Brougham'), ('Mercury', 'Montclair Marauder'), ('Mercury', 'Monterey S-55'), ('Mercury', 'Sable Wagon'),
  ('MG', '13'), ('MG', '350'), ('MG', 'EP'), ('MG', 'GT'), ('MG', 'K'), ('MG', 'L'), ('MG', 'M'), ('MG', 'TD/TF'), ('MG', 'TF Midget'), ('MG', 'Roadster'), ('MG', '1500'),
  ('Micro Compact Car', 'Smart'),
  ('Mini', '1000 Special Deluxe'), ('Mini', '1300 U9'), ('Mini', 'First'), ('Mini', 'Special'), ('Mini', 'Xn'),
  ('Mitsubishi', 'Canter'), ('Mitsubishi', 'H60W'), ('Mitsubishi', 'Proton'), ('Mitsubishi', 'Van'),
  ('Mitsubishi Fuso', 'Canter'),
  ('Morgan', '44'), ('Morgan', '1600'), ('Morgan', '3000'), ('Morgan', 'Aero'), ('Morgan', 'Plus 8 Pi'), ('Morgan', 'Plus Eight'), ('Morgan', 'Plus Four'), ('Morgan', 'Plus Six'), ('Morgan', 'Sports'),
  ('Morris', '1/4 Ton'), ('Morris', '10'), ('Morris', '1000'), ('Morris', '1000 Traveller'), ('Morris', '1100 Mk'), ('Morris', '1800 Mkii'), ('Morris', '8 Series E'), ('Morris', '8CWT'), ('Morris', 'Cooper'), ('Morris', 'Cooper S'), ('Morris', 'Eight Series'), ('Morris', 'Eight Series I'), ('Morris', 'M8'), ('Morris', 'Mini 1000 Mk'), ('Morris', 'Mini 850 L'), ('Morris', 'Mini Auto'), ('Morris', 'Mini Mk 2'), ('Morris', 'Mini Special'), ('Morris', 'Minor 8'), ('Morris', 'Minor Series'), ('Morris', 'MM8'), ('Morris', 'Oxford Series'), ('Morris', 'Tourer'), ('Morris', 'Clubman'), ('Morris', 'Moke'), ('Morris', 'Cowley Six'),
  ('Nash', 'Standard Six'), ('Nash', 'Ambassador Super'),
  ('Nilsson', 'Hearse 3D'), ('Nilsson', 'Hearse 5D'), ('Nilsson', 'S80'), ('Nilsson', 'Volvo S 80'), ('Nilsson', 'Volvo S80 Hearse'),
  ('Nissan', '100'), ('Nissan', '200'), ('Nissan', '240'), ('Nissan', '2402'), ('Nissan', '280'), ('Nissan', '300'), ('Nissan', '350'), ('Nissan', '370'), ('Nissan', '240Z'), ('Nissan', 'Infiniti'), ('Nissan', 'Mitsuoka'), ('Nissan', 'Truck'), ('Nissan', 'Almera Classic'), ('Nissan', 'Patrol Gr'),
  ('NSU', 'R080'), ('NSU', 'R080 Wankel'),
  ('Oldsmobile', '66'), ('Oldsmobile', 'Business'), ('Oldsmobile', 'Ciera SL'), ('Oldsmobile', 'Ciera SL Wagon'), ('Oldsmobile', 'Club'), ('Oldsmobile', 'Custom Cruiser Wagon'), ('Oldsmobile', 'Cutlas'), ('Oldsmobile', 'Cutlass Cruiser Wagon'), ('Oldsmobile', 'Cutlass Salon Brougham'), ('Oldsmobile', 'Cutlass Brougham'), ('Oldsmobile', 'Cutlass Supreme Brougham'), ('Oldsmobile', 'Delmont'), ('Oldsmobile', 'Delta'), ('Oldsmobile', 'Delta 98'), ('Oldsmobile', 'Deluxe'), ('Oldsmobile', 'Eighty-Eight'), ('Oldsmobile', 'Ninety Eight Regency'), ('Oldsmobile', 'Ninety-Eight'), ('Oldsmobile', 'Regency'), ('Oldsmobile', 'Rocket'), ('Oldsmobile', 'Runabout'), ('Oldsmobile', 'Series 66'), ('Oldsmobile', 'Starfire 98 Holiday'), ('Oldsmobile', 'Super 88 Holiday'), ('Oldsmobile', 'Tornado'), ('Oldsmobile', 'Delta 88 Royale Brougham'), ('Oldsmobile', 'Holiday'), ('Oldsmobile', 'F35'), ('Oldsmobile', 'F37'), ('Oldsmobile', 'F38'),
  ('Opel', 'City'), ('Opel', 'Mokka Electric'), ('Opel', 'Zafira Life'),
  ('Packard', 'Super 8'), ('Packard', 'Touring'), ('Packard', 'Clipper Super'),
  ('Panther', 'Kallista 1.6L'), ('Panther', 'Kallista 2.8L'),
  ('Peugeot', '222'), ('Peugeot', '230L'), ('Peugeot', 'Independence'), ('Peugeot', 'J5'), ('Peugeot', 'Ranch'), ('Peugeot', '2008 GT Premium EV'),
  ('Plymouth', 'Baracuda'), ('Plymouth', 'Barracuda Gran'), ('Plymouth', 'Barracuda Notchback'), ('Plymouth', 'Belverdere'), ('Plymouth', 'Business'), ('Plymouth', 'De Luxe'), ('Plymouth', 'Fury 2'), ('Plymouth', 'Fury 3'), ('Plymouth', 'Fury Gran'), ('Plymouth', 'Fury Vip'), ('Plymouth', 'Pf'), ('Plymouth', 'Pj'), ('Plymouth', 'Satelite'), ('Plymouth', 'Satellite Sebring Plus'), ('Plymouth', 'U'), ('Plymouth', 'Valiant Duster'), ('Plymouth', 'Valiant Scamp'), ('Plymouth', 'P15'), ('Plymouth', 'P7'), ('Plymouth', 'P8'),
  ('Pontiac', 'Chief'), ('Pontiac', 'Grand Safari'), ('Pontiac', 'Six'), ('Pontiac', 'Tempest Le Mans'), ('Pontiac', 'Safari'),
  ('Porsche', 'GT'),
  ('Rambler', '770 Classic'), ('Rambler', 'Ambassador 990'), ('Rambler', 'American 220'), ('Rambler', 'Classic 6'), ('Rambler', 'Classic 660'), ('Rambler', 'Classic 770'), ('Rambler', 'Custom'), ('Rambler', 'Rebel 770'), ('Rambler', 'Super'),
  ('Renault', 'Adriatik'), ('Renault', 'Burstner T625'), ('Renault', 'CV545BC'), ('Renault', 'Delfin Performance 625'), ('Renault', 'Mascott'), ('Renault', 'MT'), ('Renault', 'Nn'), ('Renault', 'R44'), ('Renault', 'Rt 6844'), ('Renault', 'Ax'), ('Renault', 'Samsung QM6'),
  ('Riley', '2 1/2 Ltr'), ('Riley', 'Elf Mk'), ('Riley', 'Elf Mkii'), ('Riley', 'Sports'),
  ('Rolls-Royce', '20 Hp'), ('Rolls-Royce', '2025'), ('Rolls-Royce', '40/50 Hp Phantom'), ('Rolls-Royce', '40/50 Silver Ghost'), ('Rolls-Royce', 'Cloud'), ('Rolls-Royce', 'Park Ward'), ('Rolls-Royce', 'Phantom 1'), ('Rolls-Royce', 'Phantom I'), ('Rolls-Royce', 'Royce'), ('Rolls-Royce', 'Seraph'), ('Rolls-Royce', 'Silver'), ('Rolls-Royce', 'Silver Cloud 1'), ('Rolls-Royce', 'Silver Cloud 11'), ('Rolls-Royce', 'Silver-Cloud I'), ('Rolls-Royce', 'Silver Shadow 1'), ('Rolls-Royce', 'Silver Shadow I'), ('Rolls-Royce', 'Spirit'), ('Rolls-Royce', 'Flying Spur'), ('Rolls-Royce', 'Black Badge Cullinan'), ('Rolls-Royce', 'Black Badge Ghost'), ('Rolls-Royce', 'Black Badge Spectre'), ('Rolls-Royce', 'Phantom Ewb'), ('Rolls-Royce', 'Ghost Ewb'),
  ('Rover', '35L'), ('Rover', 'Mark'), ('Rover', 'Mini Mk'), ('Rover', 'Mini Mkii'), ('Rover', 'Range Rover Auto'), ('Rover', 'Range Rover Efi'), ('Rover', 'Range Rover Efi Auto'), ('Rover', 'Range Rover Hse'), ('Rover', 'Range Rover Vogue'), ('Rover', 'Van Den Plas'),
  ('Saturn', 'L100/200'), ('Saturn', 'LS'), ('Saturn', 'Sc'),
  ('Simca', '1000 GL'), ('Simca', '1000 Special'), ('Simca', '1100 Grand Luxe Super'), ('Simca', '1501 Special'),
  ('Singer', 'Sm Roadster'), ('Singer', 'Sports'), ('Singer', 'Vogue Series'),
  ('Škoda', '110 L'), ('Škoda', '120 GLS'), ('Škoda', '120 L'), ('Škoda', '120 LS'),
  ('Smart', 'Brabus'), ('Smart', 'Cabrio'), ('Smart', 'City'), ('Smart', 'Coupe'), ('Smart', 'Electric Drive'), ('Smart', 'Fourtwo'), ('Smart', 'Mcc'), ('Smart', 'Mcc Smart'), ('Smart', 'Passion'), ('Smart', 'Forfour Ed'), ('Smart', 'MC01'),
  ('Standard', 'Flying'),
  ('Studebaker', 'Lark 8'),
  ('Subaru', '4WD'), ('Subaru', '700'), ('Subaru', 'DL'), ('Subaru', 'E12'), ('Subaru', 'Gft'), ('Subaru', 'GL'), ('Subaru', 'Glf'), ('Subaru', 'Gsr'), ('Subaru', 'Sedan'), ('Subaru', 'Wagon'),
  ('Sunbeam', '12-16HP'), ('Sunbeam', 'Alpine Series'), ('Sunbeam', 'Mk'), ('Sunbeam', 'Talbot'), ('Sunbeam', 'Tourer'), ('Sunbeam', 'Alpine Roadster'),
  ('Superior', 'Cadillac Brougham Begrafenisauto'),
  ('Suzuki', 'Every Wagon'), ('Suzuki', 'Grand Vitara V6'), ('Suzuki', 'Kizashi S'), ('Suzuki', 'SA310'), ('Suzuki', 'Samurai J'), ('Suzuki', 'Sc'), ('Suzuki', 'Sj'), ('Suzuki', 'Sj 40'), ('Suzuki', 'Sj 410V'), ('Suzuki', 'SJ410Q'), ('Suzuki', 'ST90V'), ('Suzuki', 'Sx'), ('Suzuki', 'Wagon'), ('Suzuki', 'Lj'),
  ('Talbot', 'Simca Sunbeam Lotus'),
  ('Toth Es Fiai', 'Clever'),
  ('Toyota', 'Classic'), ('Toyota', 'Cruiser'), ('Toyota', 'E-JZX100'), ('Toyota', 'GT'), ('Toyota', 'Mark'), ('Toyota', 'Mem'), ('Toyota', 'Model F'), ('Toyota', 'Tourer'), ('Toyota', 'Truck'), ('Toyota', 'Bz Limited'), ('Toyota', 'BZ4X Touring'), ('Toyota', 'Commuter'), ('Toyota', 'Hiace Majesty'),
  ('Trabant', '601 Special'), ('Trabant', 'P 601 LS'), ('Trabant', 'P 601 LX'), ('Trabant', 'P601'), ('Trabant', 'P601 K'), ('Trabant', 'P601L'),
  ('Triumph', '1200 Herald'), ('Triumph', '13/60 Herald'), ('Triumph', '1300 Tc'), ('Triumph', '1500 Tc'), ('Triumph', '20 Tr 3'), ('Triumph', '2500 S Auto'), ('Triumph', 'GT6 Mk3'), ('Triumph', 'MK2'), ('Triumph', 'Spitfire 1500 Tc'), ('Triumph', 'Spitfire Mk'), ('Triumph', 'Spitfire Mk 1V'), ('Triumph', 'Spitfire Mk2'), ('Triumph', 'Spitfire Mk3'), ('Triumph', 'Spitfire Mk4'), ('Triumph', 'Spitfire 4'), ('Triumph', 'Sports'), ('Triumph', 'Super 7'), ('Triumph', 'Tr'), ('Triumph', 'TR4 Irs'), ('Triumph', 'TR4A Irs'), ('Triumph', 'TR5 PI'), ('Triumph', 'TR6 PI'), ('Triumph', 'Vitesse 6'), ('Triumph', '2000 MK2'),
  ('TVR', 'Chimera'), ('TVR', 'Chimaera 500'), ('TVR', '290'),
  ('Vanster', 'Vanster'),
  ('Vauxhall', 'Dx'), ('Vauxhall', 'Eagle Quest'), ('Vauxhall', 'Gy'), ('Vauxhall', 'J14'), ('Vauxhall', 'Sports'), ('Vauxhall', 'Vx'),
  ('Volga', 'Gaz-M21'),
  ('Volkswagen', '1100'), ('Volkswagen', '1200'), ('Volkswagen', '1500 S'), ('Volkswagen', '166'), ('Volkswagen', '18'), ('Volkswagen', '19 E'), ('Volkswagen', '204'), ('Volkswagen', '211'), ('Volkswagen', '221'), ('Volkswagen', '224'), ('Volkswagen', '241'), ('Volkswagen', '251'), ('Volkswagen', '253'), ('Volkswagen', '28'), ('Volkswagen', '3BG'), ('Volkswagen', '411 Le'), ('Volkswagen', '7HK'), ('Volkswagen', 'Cabriolet'), ('Volkswagen', 'Joker'), ('Volkswagen', 'Kasten'), ('Volkswagen', 'Tourer Van 500 Mq'), ('Volkswagen', 'Variant'), ('Volkswagen', 'Westfalia'), ('Volkswagen', 'WG2211'), ('Volkswagen', 'Golf III'), ('Volkswagen', 'GLI'), ('Volkswagen', 'Jetta Wagon'),
  ('Volvo', '60'), ('Volvo', 'B 18'), ('Volvo', 'L 3314'), ('Volvo', 'L 3314 A'), ('Volvo', 'L3304'), ('Volvo', 'P 18'),
  ('Wartburg', 'Tourist'),
  ('Westfalia Mobil Gmbh', 'Nugget'),
  ('Willys', '1/4 Ton'), ('Willys', '77'), ('Willys', 'Jeep Cj 5'), ('Willys', 'Jeep Cj-3B'), ('Willys', 'Jeep M-38'), ('Willys', 'Jeep Mb'), ('Willys', 'Knight 70'), ('Willys', 'M 38 A1'), ('Willys', 'M B'), ('Willys', 'M B Jeep'), ('Willys', 'Ma'), ('Willys', 'Willeys'),
  ('XPeng', 'G6 Long Range'), ('XPeng', 'G6 Standard Range'),
  ('Yucon', 'Microliner Yucon')
) as s(make, model)
join public.catalog_makes m on lower(m.name) = lower(s.make)
where mo.make_id = m.id and lower(mo.name) = lower(s.model) and not mo.hidden;

-- 5. The places of the new ones among a make's popular models.
update public.catalog_models mo
set picker_order = null
from public.catalog_makes m
where mo.make_id = m.id and lower(m.name) = 'morgan' and lower(mo.name) = '44' and mo.picker_order is not null;

update public.catalog_models mo
set picker_order = s.place
from (values
  ('Audi', 'A3', 1), ('Audi', 'A4', 2), ('Audi', 'A5', 3), ('Audi', 'A6', 4), ('Audi', 'Q5', 5), ('Audi', 'R8', 6), ('Audi', 'RS3', 7), ('Audi', 'S3', 8), ('Audi', 'S4', 9), ('Audi', 'S5', 10), ('Audi', 'TT', 11), ('Audi', 'TT RS', 12), ('Audi', 'TTS', 13),
  ('BMW', '1 Series', 1), ('BMW', '1M', 2), ('BMW', '2 Series', 3), ('BMW', '3 Series', 4), ('BMW', '4 Series', 5), ('BMW', '5 Series', 6), ('BMW', '2002', 7), ('BMW', 'M2', 8), ('BMW', 'M3', 9), ('BMW', 'M4', 10), ('BMW', 'M5', 11), ('BMW', 'X5', 12), ('BMW', 'Z3', 13), ('BMW', 'Z4', 14),
  ('Buick', 'Century', 1), ('Buick', 'Electra', 2), ('Buick', 'Grand National', 3), ('Buick', 'GS', 4), ('Buick', 'Le Sabre', 5), ('Buick', 'Regal', 6), ('Buick', 'Riviera', 7), ('Buick', 'Skylark', 8),
  ('Cadillac', 'Ats', 1), ('Cadillac', 'CT4', 2), ('Cadillac', 'CT5', 3), ('Cadillac', 'Cts', 4), ('Cadillac', 'CTS-V', 5), ('Cadillac', 'De Ville', 6), ('Cadillac', 'El Dorado', 7), ('Cadillac', 'Escalade', 8), ('Cadillac', 'Seville', 9), ('Cadillac', 'Xlr', 10),
  ('Citroën', '2CV', 1), ('Citroën', 'Ax', 2), ('Citroën', 'C2', 3), ('Citroën', 'C4', 4), ('Citroën', 'CX', 5), ('Citroën', 'DS3', 6), ('Citroën', 'Saxo', 7), ('Citroën', 'Xantia', 8), ('Citroën', 'Xsara', 9), ('Citroën', 'ZX', 10),
  ('Ford', 'Bronco', 1), ('Ford', 'Escort', 2), ('Ford', 'Explorer', 3), ('Ford', 'F-150', 4), ('Ford', 'F-150 Raptor', 5), ('Ford', 'Falcon', 6), ('Ford', 'Fiesta', 7), ('Ford', 'Fiesta ST', 8), ('Ford', 'Focus', 9), ('Ford', 'Focus RS', 10), ('Ford', 'Focus ST', 11), ('Ford', 'Fusion', 12), ('Ford', 'Maverick', 13), ('Ford', 'Mustang', 14), ('Ford', 'Ranger', 15), ('Ford', 'Shelby GT350', 16), ('Ford', 'Shelby GT500', 17), ('Ford', 'Sierra', 18),
  ('GMC', 'Canyon', 1), ('GMC', 'Jimmy', 2), ('GMC', 'Sierra', 3), ('GMC', 'Sierra 1500', 4), ('GMC', 'Sonoma', 5), ('GMC', 'Syclone', 6), ('GMC', 'Typhoon', 7), ('GMC', 'Yukon', 8),
  ('Hyundai', 'Accent', 1), ('Hyundai', 'Elantra', 2), ('Hyundai', 'Elantra N', 3), ('Hyundai', 'Genesis', 4), ('Hyundai', 'Genesis Coupe', 5), ('Hyundai', 'i20', 6), ('Hyundai', 'i30', 7), ('Hyundai', 'Ioniq 5', 8), ('Hyundai', 'Kona', 9), ('Hyundai', 'Sonata', 10), ('Hyundai', 'Tiburon', 11), ('Hyundai', 'Veloster', 12), ('Hyundai', 'Veloster N', 13),
  ('Mazda', '323', 1), ('Mazda', '626', 2), ('Mazda', 'B2000', 3), ('Mazda', 'CX-5', 4), ('Mazda', 'MAZDA2', 5), ('Mazda', 'MAZDA3', 6), ('Mazda', 'MAZDA6', 7), ('Mazda', 'Mazdaspeed3', 8), ('Mazda', 'MX-3', 9), ('Mazda', 'MX-5', 10), ('Mazda', 'MX-6', 11), ('Mazda', 'RX-7', 12), ('Mazda', 'RX-8', 13),
  ('Mercedes-Benz', '190 E', 1), ('Mercedes-Benz', 'A-Class', 2), ('Mercedes-Benz', 'AMG GT', 3), ('Mercedes-Benz', 'C-Class', 4), ('Mercedes-Benz', 'C63 AMG', 5), ('Mercedes-Benz', 'CLA', 6), ('Mercedes-Benz', 'CLK', 7), ('Mercedes-Benz', 'CLS', 8), ('Mercedes-Benz', 'E-Class', 9), ('Mercedes-Benz', 'E63 AMG', 10), ('Mercedes-Benz', 'G-Class', 11), ('Mercedes-Benz', 'S-Class', 12), ('Mercedes-Benz', 'SL', 13), ('Mercedes-Benz', 'SLK', 14),
  ('Mini', 'Clubman', 1), ('Mini', 'Cooper', 2), ('Mini', 'Cooper S', 3), ('Mini', 'Countryman', 4), ('Mini', 'Jcw', 5), ('Mini', 'Paceman', 6),
  ('Morgan', '4/4', 1), ('Morgan', 'Aero 8', 2), ('Morgan', 'Plus 4', 3), ('Morgan', 'Plus 6', 4), ('Morgan', 'Plus 8', 5), ('Morgan', 'Roadster', 6),
  ('Pontiac', 'Fiero', 1), ('Pontiac', 'Fire Bird', 2), ('Pontiac', 'G6', 3), ('Pontiac', 'G8', 4), ('Pontiac', 'Grand Am', 5), ('Pontiac', 'Grand Prix', 6), ('Pontiac', 'Gto', 7), ('Pontiac', 'Solstice', 8), ('Pontiac', 'Sunfire', 9), ('Pontiac', 'Trans Am', 10), ('Pontiac', 'Vibe', 11),
  ('Renault', '5', 1), ('Renault', '5 Turbo', 2), ('Renault', '19', 3), ('Renault', 'Alpine', 4), ('Renault', 'Clio', 5), ('Renault', 'Clio RS', 6), ('Renault', 'Clio V6', 7), ('Renault', 'Laguna', 8), ('Renault', 'Megane', 9), ('Renault', 'Megane RS', 10), ('Renault', 'Scenic', 11), ('Renault', 'Twingo', 12),
  ('SEAT', 'Arosa', 1), ('SEAT', 'Ateca', 2), ('SEAT', 'Cordoba', 3), ('SEAT', 'Ibiza', 4), ('SEAT', 'Leon', 5), ('SEAT', 'Leon Cupra', 6), ('SEAT', 'Toledo', 7),
  ('Škoda', 'Fabia', 1), ('Škoda', 'Favorit', 2), ('Škoda', 'Kodiaq', 3), ('Škoda', 'Octavia', 4), ('Škoda', 'Octavia vRS', 5), ('Škoda', 'Superb', 6), ('Škoda', 'Yeti', 7),
  ('Subaru', 'Ascent', 1), ('Subaru', 'Baja', 2), ('Subaru', 'Brz', 3), ('Subaru', 'Crosstrek', 4), ('Subaru', 'Forester', 5), ('Subaru', 'Impreza', 6), ('Subaru', 'Legacy', 7), ('Subaru', 'Levorg', 8), ('Subaru', 'Outback', 9), ('Subaru', 'Svx', 10), ('Subaru', 'Wrx', 11), ('Subaru', 'WRX STI', 12),
  ('Toyota', '4-Runner', 1), ('Toyota', '86', 2), ('Toyota', 'AE86', 3), ('Toyota', 'Camry', 4), ('Toyota', 'Celica', 5), ('Toyota', 'Corolla', 6), ('Toyota', 'Gr Corolla', 7), ('Toyota', 'Gr Supra', 8), ('Toyota', 'Gr Yaris', 9), ('Toyota', 'GR86', 10), ('Toyota', 'Land Cruiser', 11), ('Toyota', 'MR2', 12), ('Toyota', 'Supra', 13), ('Toyota', 'Tacoma', 14), ('Toyota', 'Tundra', 15),
  ('Volkswagen', 'Beetle', 1), ('Volkswagen', 'CC', 2), ('Volkswagen', 'Corrado', 3), ('Volkswagen', 'Golf', 4), ('Volkswagen', 'Golf GTI', 5), ('Volkswagen', 'Golf R', 6), ('Volkswagen', 'Jetta', 7), ('Volkswagen', 'Jetta GLI', 8), ('Volkswagen', 'Passat', 9), ('Volkswagen', 'Polo', 10), ('Volkswagen', 'R32', 11), ('Volkswagen', 'Scirocco', 12), ('Volkswagen', 'Type 2', 13)
) as s(make, model, place)
join public.catalog_makes m on lower(m.name) = lower(s.make)
where mo.make_id = m.id and lower(mo.name) = lower(s.model) and mo.picker_order is distinct from s.place;
-- ---------- end of catalogue seed ----------
