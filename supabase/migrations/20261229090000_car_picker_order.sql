-- What the car picker shows first.
--
-- DRVN's list holds about 4,900 models, and most of them are never chosen:
-- shown whole, a make's list is too long to read (95 Volkswagens, 307
-- Mercedes-Benz). The picker shows the popular makes, then a make's popular
-- models, and keeps the rest behind one line; typing finds every one of them.
--
-- popularity_decile can't say which those are: it counts road cars worldwide,
-- so it puts Opel above Subaru and a Nissan Dualis above a 350Z. So the order
-- is written by hand, here, and kept as data, so it can change without a
-- release: picker_order on a make or a model is its place among the ones shown
-- first, and null is every other one. A make where no model has a place shows
-- its whole list, so a long one gets its order here.
--
-- Adds two nullable columns and fills them by name. Adds no row, renames
-- nothing, and no read that matches a car to a part uses them. On a new
-- database the catalogue is empty until scripts/import-vehiclesdb.mjs runs;
-- it runs the seed below again when it has filled it.

alter table public.catalog_makes
  add column picker_order smallint,
  add constraint catalog_makes_picker_order_check check (picker_order > 0);
alter table public.catalog_models
  add column picker_order smallint,
  add constraint catalog_models_picker_order_check check (picker_order > 0);

comment on column public.catalog_makes.picker_order is
  'Place among the makes the car picker shows first; null is shown with the rest.';
comment on column public.catalog_models.picker_order is
  'Place among its make''s models the car picker shows first; null is shown with the rest.';

-- ---------- catalogue seed ----------
update public.catalog_makes m
set picker_order = s.place
from (values
  ('Audi', 1),
  ('BMW', 2),
  ('Chevrolet', 3),
  ('Dodge', 4),
  ('Ford', 5),
  ('Honda', 6),
  ('Hyundai', 7),
  ('Lexus', 8),
  ('Mazda', 9),
  ('Mercedes-Benz', 10),
  ('Mitsubishi', 11),
  ('Nissan', 12),
  ('Porsche', 13),
  ('Subaru', 14),
  ('Toyota', 15),
  ('Volkswagen', 16)
) as s(make, place)
where lower(m.name) = lower(s.make)
  and m.picker_order is distinct from s.place;

update public.catalog_models mo
set picker_order = s.place
from (values
  ('Alpina', 'B3', 1), ('Alpina', 'B3 Touring', 2), ('Alpina', 'B7', 3),
  ('Austin', '1300', 1), ('Austin', 'A30', 2), ('Austin', 'A35', 3), ('Austin', 'A40', 4), ('Austin', 'Allegro', 5), ('Austin', 'Healey', 6), ('Austin', 'Maxi', 7), ('Austin', 'Metro', 8), ('Austin', 'Mini', 9), ('Austin', 'Princess', 10), ('Austin', 'Seven', 11),
  ('Bentley', 'Arnage', 1), ('Bentley', 'Azure', 2), ('Bentley', 'Bentayga', 3), ('Bentley', 'Brooklands', 4), ('Bentley', 'Continental', 5), ('Bentley', 'Continental GT', 6), ('Bentley', 'Continental R', 7), ('Bentley', 'Flying Spur', 8), ('Bentley', 'Mulsanne', 9), ('Bentley', 'Turbo R', 10),
  ('BYD', 'Atto 2', 1), ('BYD', 'Atto 3', 2), ('BYD', 'Dolphin', 3), ('BYD', 'Han', 4), ('BYD', 'Seal', 5), ('BYD', 'Sealion 7', 6),
  ('Chery', 'Omoda 5', 1), ('Chery', 'Tiggo 4', 2), ('Chery', 'Tiggo 7', 3), ('Chery', 'Tiggo 8', 4),
  ('Daewoo', 'Kalos', 1), ('Daewoo', 'Lacetti', 2), ('Daewoo', 'Lanos', 3), ('Daewoo', 'Leganza', 4), ('Daewoo', 'Matiz', 5), ('Daewoo', 'Nubira', 6),
  ('Daimler', 'Conquest', 1), ('Daimler', 'DB18', 2), ('Daimler', 'Double Six', 3), ('Daimler', 'Sovereign', 4), ('Daimler', 'SP250', 5), ('Daimler', 'Super V8', 6),
  ('De Soto', 'Adventurer', 1), ('De Soto', 'Airflow', 2), ('De Soto', 'Custom', 3), ('De Soto', 'Diplomat', 4), ('De Soto', 'Firedome', 5), ('De Soto', 'Fireflite', 6), ('De Soto', 'Firesweep', 7),
  ('Great Wall', 'Haval H6', 1), ('Great Wall', 'Haval Jolion', 2), ('Great Wall', 'Ora 03', 3), ('Great Wall', 'Tank 300', 4), ('Great Wall', 'Tank 500', 5),
  ('Jensen', '541R', 1), ('Jensen', 'CV8', 2), ('Jensen', 'Ff', 3), ('Jensen', 'Interceptor', 4), ('Jensen', 'Jensen-Healey', 5),
  ('Lada', '2101', 1), ('Lada', '2103', 2), ('Lada', '2105', 3), ('Lada', '2106', 4), ('Lada', '2107', 5), ('Lada', '4X4', 6), ('Lada', 'Niva', 7), ('Lada', 'Samara', 8),
  ('Leyland', 'Mini', 1), ('Leyland', 'Mini Clubman', 2), ('Leyland', 'Mini Moke', 3), ('Leyland', 'Princess', 4),
  ('McLaren', '570S', 1), ('McLaren', '600LT', 2), ('McLaren', '650S', 3), ('McLaren', '720S', 4), ('McLaren', '750S', 5), ('McLaren', '765LT', 6), ('McLaren', 'Artura', 7), ('McLaren', 'GT', 8), ('McLaren', 'MP4-12C', 9), ('McLaren', 'Senna', 10),
  ('Morgan', '44', 1), ('Morgan', 'Aero 8', 2), ('Morgan', 'Plus 4', 3), ('Morgan', 'Plus 6', 4), ('Morgan', 'Plus 8', 5), ('Morgan', 'Roadster', 6),
  ('Morris', 'Marina', 1), ('Morris', 'Mini', 2), ('Morris', 'Mini Cooper', 3), ('Morris', 'Minor', 4), ('Morris', 'Oxford', 5),
  ('Packard', '120', 1), ('Packard', 'Caribbean', 2), ('Packard', 'Clipper', 3), ('Packard', 'Patrician', 4), ('Packard', 'Twelve', 5),
  ('Rambler', 'Ambassador', 1), ('Rambler', 'American', 2), ('Rambler', 'Classic', 3), ('Rambler', 'Javelin', 4), ('Rambler', 'Rebel', 5),
  ('Riley', 'Elf', 1), ('Riley', 'Kestrel', 2), ('Riley', 'Pathfinder', 3),
  ('Rolls-Royce', 'Camargue', 1), ('Rolls-Royce', 'Corniche', 2), ('Rolls-Royce', 'Cullinan', 3), ('Rolls-Royce', 'Dawn', 4), ('Rolls-Royce', 'Ghost', 5), ('Rolls-Royce', 'Phantom', 6), ('Rolls-Royce', 'Silver Cloud', 7), ('Rolls-Royce', 'Silver Shadow', 8), ('Rolls-Royce', 'Silver Spirit', 9), ('Rolls-Royce', 'Silver Spur', 10), ('Rolls-Royce', 'Wraith', 11),
  ('Rover', '25', 1), ('Rover', '45', 2), ('Rover', '75', 3), ('Rover', '200', 4), ('Rover', '220', 5), ('Rover', '400', 6), ('Rover', '3500', 7), ('Rover', 'Metro', 8), ('Rover', 'Mini', 9), ('Rover', 'SD1', 10),
  ('Saturn', 'Aura', 1), ('Saturn', 'Ion', 2), ('Saturn', 'Outlook', 3), ('Saturn', 'SC2', 4), ('Saturn', 'Sky', 5), ('Saturn', 'Vue', 6),
  ('Simca', '1000', 1), ('Simca', '1100', 2), ('Simca', 'Aronde', 3), ('Simca', 'Vedette', 4),
  ('Singer', 'Chamois', 1), ('Singer', 'Gazelle', 2), ('Singer', 'Le Mans', 3), ('Singer', 'Vogue', 4),
  ('Smart', 'Forfour', 1), ('Smart', 'Fortwo', 2), ('Smart', 'Roadster', 3), ('Smart', 'Roadster-Coupe', 4),
  ('Studebaker', 'Avanti', 1), ('Studebaker', 'Champion', 2), ('Studebaker', 'Commander', 3), ('Studebaker', 'Daytona', 4), ('Studebaker', 'Hawk', 5), ('Studebaker', 'Lark', 6), ('Studebaker', 'President', 7), ('Studebaker', 'Silver Hawk', 8),
  ('Sunbeam', 'Alpine', 1), ('Sunbeam', 'Imp', 2), ('Sunbeam', 'Rapier', 3), ('Sunbeam', 'Stiletto', 4), ('Sunbeam', 'Tiger', 5),
  ('Triumph', 'Dolomite', 1), ('Triumph', 'GT6', 2), ('Triumph', 'Herald', 3), ('Triumph', 'Spitfire', 4), ('Triumph', 'Stag', 5), ('Triumph', 'TR3', 6), ('Triumph', 'TR4', 7), ('Triumph', 'TR5', 8), ('Triumph', 'TR6', 9), ('Triumph', 'TR7', 10), ('Triumph', 'TR8', 11), ('Triumph', 'Vitesse', 12),
  ('TVR', '350i', 1), ('TVR', 'Cerbera', 2), ('TVR', 'Chimaera', 3), ('TVR', 'Griffith', 4), ('TVR', 'Sagaris', 5), ('TVR', 'T350C', 6), ('TVR', 'Tamora', 7), ('TVR', 'Tasmin', 8), ('TVR', 'Tuscan', 9),
  ('Willys', 'CJ-3B', 1), ('Willys', 'CJ2A', 2), ('Willys', 'Jeep', 3), ('Willys', 'M38', 4), ('Willys', 'Overland', 5),
  ('Acura', 'Ilx', 1), ('Acura', 'Integra', 2), ('Acura', 'Integra Type S', 3), ('Acura', 'Legend', 4), ('Acura', 'Nsx', 5), ('Acura', 'Rsx', 6), ('Acura', 'Rsx Type S', 7), ('Acura', 'Tl', 8), ('Acura', 'Tlx', 9), ('Acura', 'Tsx', 10),
  ('Alfa Romeo', '147', 1), ('Alfa Romeo', '156', 2), ('Alfa Romeo', '159', 3), ('Alfa Romeo', '4C', 4), ('Alfa Romeo', 'Brera', 5), ('Alfa Romeo', 'Giulia', 6), ('Alfa Romeo', 'Giulietta', 7), ('Alfa Romeo', 'GT', 8), ('Alfa Romeo', 'GTV', 9), ('Alfa Romeo', 'Mito', 10), ('Alfa Romeo', 'Spider', 11), ('Alfa Romeo', 'Stelvio', 12),
  ('Aston Martin', 'DB9', 1), ('Aston Martin', 'DB11', 2), ('Aston Martin', 'Dbs', 3), ('Aston Martin', 'Rapide', 4), ('Aston Martin', 'V8', 5), ('Aston Martin', 'Vanquish', 6), ('Aston Martin', 'Vantage', 7),
  ('Audi', 'A3', 1), ('Audi', 'A4', 2), ('Audi', 'A5', 3), ('Audi', 'A6', 4), ('Audi', 'Q5', 5), ('Audi', 'R8', 6), ('Audi', 'RS3', 7), ('Audi', 'S3', 8), ('Audi', 'S4', 9), ('Audi', 'S5', 10), ('Audi', 'TT', 11), ('Audi', 'TTS', 12),
  ('BMW', '1 Series', 1), ('BMW', '2 Series', 2), ('BMW', '3 Series', 3), ('BMW', '4 Series', 4), ('BMW', '5 Series', 5), ('BMW', 'M2', 6), ('BMW', 'M3', 7), ('BMW', 'M4', 8), ('BMW', 'M5', 9), ('BMW', 'X5', 10), ('BMW', 'Z3', 11), ('BMW', 'Z4', 12),
  ('Buick', 'Century', 1), ('Buick', 'Electra', 2), ('Buick', 'GS', 3), ('Buick', 'Le Sabre', 4), ('Buick', 'Regal', 5), ('Buick', 'Riviera', 6), ('Buick', 'Skylark', 7),
  ('Cadillac', 'Ats', 1), ('Cadillac', 'CT4', 2), ('Cadillac', 'CT5', 3), ('Cadillac', 'Cts', 4), ('Cadillac', 'De Ville', 5), ('Cadillac', 'El Dorado', 6), ('Cadillac', 'Escalade', 7), ('Cadillac', 'Seville', 8), ('Cadillac', 'Xlr', 9),
  ('Chevrolet', 'Blazer', 1), ('Chevrolet', 'C-10', 2), ('Chevrolet', 'Camaro', 3), ('Chevrolet', 'Chevelle', 4), ('Chevrolet', 'Cobalt', 5), ('Chevrolet', 'Colorado', 6), ('Chevrolet', 'Corvette', 7), ('Chevrolet', 'Cruze', 8), ('Chevrolet', 'Malibu', 9), ('Chevrolet', 'Nova', 10), ('Chevrolet', 'Silverado', 11), ('Chevrolet', 'SS', 12),
  ('Chrysler', '300', 1), ('Chrysler', '300 C', 2), ('Chrysler', '300 SRT8', 3), ('Chrysler', 'Conquest', 4), ('Chrysler', 'Crossfire', 5), ('Chrysler', 'Pacifica', 6), ('Chrysler', 'Prowler', 7), ('Chrysler', 'Pt Cruiser', 8), ('Chrysler', 'Sebring', 9),
  ('Citroën', 'Ax', 1), ('Citroën', 'C2', 2), ('Citroën', 'C4', 3), ('Citroën', 'CX', 4), ('Citroën', 'DS3', 5), ('Citroën', 'Saxo', 6), ('Citroën', 'Xantia', 7), ('Citroën', 'Xsara', 8), ('Citroën', 'ZX', 9),
  ('Daihatsu', 'Charade', 1), ('Daihatsu', 'Copen', 2), ('Daihatsu', 'Cuore', 3), ('Daihatsu', 'Mira', 4), ('Daihatsu', 'Sirion', 5), ('Daihatsu', 'Terios', 6),
  ('Datsun', '1200', 1), ('Datsun', '240 Z', 2), ('Datsun', '260 Z', 3), ('Datsun', '280 Z', 4), ('Datsun', '280ZX', 5), ('Datsun', '510', 6), ('Datsun', 'Bluebird', 7), ('Datsun', 'Fairlady', 8), ('Datsun', 'Sunny', 9),
  ('Dodge', 'Challenger', 1), ('Dodge', 'Charger', 2), ('Dodge', 'Dakota', 3), ('Dodge', 'Dart', 4), ('Dodge', 'Daytona', 5), ('Dodge', 'Durango', 6), ('Dodge', 'Magnum', 7), ('Dodge', 'Neon', 8), ('Dodge', 'Ram', 9), ('Dodge', 'Srt-4', 10), ('Dodge', 'Stealth', 11), ('Dodge', 'Viper', 12),
  ('Ferrari', '308', 1), ('Ferrari', '328', 2), ('Ferrari', '348', 3), ('Ferrari', '360', 4), ('Ferrari', '458', 5), ('Ferrari', '488', 6), ('Ferrari', 'F355', 7), ('Ferrari', 'F430', 8), ('Ferrari', 'F8 Tributo', 9), ('Ferrari', 'Testa Rossa', 10),
  ('Fiat', '124 Spider', 1), ('Fiat', '500', 2), ('Fiat', '500 Abarth', 3), ('Fiat', 'Abarth 124 Spider', 4), ('Fiat', 'Abarth 500', 5), ('Fiat', 'Abarth 595', 6), ('Fiat', 'Coupe', 7), ('Fiat', 'Panda', 8), ('Fiat', 'Punto', 9), ('Fiat', 'Uno', 10), ('Fiat', 'X1/9', 11),
  ('Ford', 'Bronco', 1), ('Ford', 'Escort', 2), ('Ford', 'Explorer', 3), ('Ford', 'F-150', 4), ('Ford', 'Falcon', 5), ('Ford', 'Fiesta', 6), ('Ford', 'Focus', 7), ('Ford', 'Fusion', 8), ('Ford', 'Maverick', 9), ('Ford', 'Mustang', 10), ('Ford', 'Ranger', 11), ('Ford', 'Sierra', 12),
  ('GMC', 'Canyon', 1), ('GMC', 'Jimmy', 2), ('GMC', 'Sierra', 3), ('GMC', 'Sierra 1500', 4), ('GMC', 'Sonoma', 5), ('GMC', 'Typhoon', 6), ('GMC', 'Yukon', 7),
  ('Holden', 'Astra', 1), ('Holden', 'Calais', 2), ('Holden', 'Commodore', 3), ('Holden', 'Maloo', 4), ('Holden', 'Monaro', 5), ('Holden', 'Torana', 6),
  ('Honda', 'Accord', 1), ('Honda', 'Civic', 2), ('Honda', 'Civic Si', 3), ('Honda', 'Civic Type R', 4), ('Honda', 'CR-X', 5), ('Honda', 'CR-Z', 6), ('Honda', 'Del Sol', 7), ('Honda', 'Fit', 8), ('Honda', 'Integra', 9), ('Honda', 'Nsx', 10), ('Honda', 'Prelude', 11), ('Honda', 'S2000', 12),
  ('Hyundai', 'Accent', 1), ('Hyundai', 'Elantra', 2), ('Hyundai', 'Genesis', 3), ('Hyundai', 'Genesis Coupe', 4), ('Hyundai', 'i20', 5), ('Hyundai', 'i30', 6), ('Hyundai', 'Ioniq 5', 7), ('Hyundai', 'Kona', 8), ('Hyundai', 'Sonata', 9), ('Hyundai', 'Tiburon', 10), ('Hyundai', 'Veloster', 11),
  ('Infiniti', 'FX35', 1), ('Infiniti', 'G20', 2), ('Infiniti', 'G35', 3), ('Infiniti', 'G37', 4), ('Infiniti', 'J30', 5), ('Infiniti', 'M35', 6), ('Infiniti', 'Q45', 7), ('Infiniti', 'Q50', 8), ('Infiniti', 'Q60', 9),
  ('Isuzu', 'Amigo', 1), ('Isuzu', 'Bellett', 2), ('Isuzu', 'D-Max', 3), ('Isuzu', 'Gemini', 4), ('Isuzu', 'Piazza', 5), ('Isuzu', 'Trooper', 6), ('Isuzu', 'Vehicross', 7),
  ('Jaguar', 'E-Type', 1), ('Jaguar', 'F-Type', 2), ('Jaguar', 'S-Type', 3), ('Jaguar', 'X-Type', 4), ('Jaguar', 'Xe', 5), ('Jaguar', 'XF', 6), ('Jaguar', 'Xj', 7), ('Jaguar', 'XJ-S', 8), ('Jaguar', 'XJ6', 9), ('Jaguar', 'Xk', 10), ('Jaguar', 'XK8', 11), ('Jaguar', 'Xkr', 12),
  ('Jeep', 'Cherokee', 1), ('Jeep', 'CJ-5', 2), ('Jeep', 'CJ-7', 3), ('Jeep', 'Compass', 4), ('Jeep', 'Gladiator', 5), ('Jeep', 'Grand Cherokee', 6), ('Jeep', 'Renegade', 7), ('Jeep', 'Wagoneer', 8), ('Jeep', 'Wrangler', 9), ('Jeep', 'Wrangler Unlimited', 10),
  ('Kia', 'Ceed', 1), ('Kia', 'EV6', 2), ('Kia', 'Forte', 3), ('Kia', 'Optima', 4), ('Kia', 'Pro Ceed', 5), ('Kia', 'Rio', 6), ('Kia', 'Sorento', 7), ('Kia', 'Soul', 8), ('Kia', 'Sportage', 9), ('Kia', 'Stinger', 10), ('Kia', 'Telluride', 11),
  ('Lamborghini', 'Aventador', 1), ('Lamborghini', 'Countach', 2), ('Lamborghini', 'Diablo', 3), ('Lamborghini', 'Gallardo', 4), ('Lamborghini', 'Huracan', 5), ('Lamborghini', 'Murcielago', 6), ('Lamborghini', 'Urus', 7),
  ('Lancia', 'Beta', 1), ('Lancia', 'Delta', 2), ('Lancia', 'Delta Hf Integrale', 3), ('Lancia', 'Fulvia', 4), ('Lancia', 'Stratos', 5), ('Lancia', 'Thema', 6),
  ('Land Rover', 'Defender', 1), ('Land Rover', 'Discovery', 2), ('Land Rover', 'Freelander', 3), ('Land Rover', 'LR3', 4), ('Land Rover', 'LR4', 5), ('Land Rover', 'Range Rover', 6), ('Land Rover', 'Range Rover Evoque', 7), ('Land Rover', 'Range Rover Sport', 8),
  ('Lexus', 'ES', 1), ('Lexus', 'GS', 2), ('Lexus', 'GS F', 3), ('Lexus', 'GX', 4), ('Lexus', 'IS', 5), ('Lexus', 'IS F', 6), ('Lexus', 'LC', 7), ('Lexus', 'LS', 8), ('Lexus', 'LX', 9), ('Lexus', 'RC', 10), ('Lexus', 'RC F', 11), ('Lexus', 'SC', 12),
  ('Lincoln', 'Continental', 1), ('Lincoln', 'Navigator', 2), ('Lincoln', 'Town Car', 3),
  ('Lotus', 'Elan', 1), ('Lotus', 'Elise', 2), ('Lotus', 'Emira', 3), ('Lotus', 'Esprit', 4), ('Lotus', 'Europa', 5), ('Lotus', 'Evora', 6), ('Lotus', 'Exige', 7), ('Lotus', 'Seven', 8),
  ('Maserati', 'Bi Turbo', 1), ('Maserati', 'Coupe', 2), ('Maserati', 'Ghibli', 3), ('Maserati', 'Gran Turismo', 4), ('Maserati', 'MC20', 5), ('Maserati', 'Quattroporte', 6), ('Maserati', 'Spyder', 7),
  ('Mazda', '323', 1), ('Mazda', '626', 2), ('Mazda', 'B2000', 3), ('Mazda', 'CX-5', 4), ('Mazda', 'MAZDA2', 5), ('Mazda', 'MAZDA3', 6), ('Mazda', 'MAZDA6', 7), ('Mazda', 'MX-3', 8), ('Mazda', 'MX-5', 9), ('Mazda', 'MX-6', 10), ('Mazda', 'RX-7', 11), ('Mazda', 'RX-8', 12),
  ('Mercedes-Benz', '190 E', 1), ('Mercedes-Benz', 'A-Class', 2), ('Mercedes-Benz', 'AMG GT', 3), ('Mercedes-Benz', 'C-Class', 4), ('Mercedes-Benz', 'CLA', 5), ('Mercedes-Benz', 'CLK', 6), ('Mercedes-Benz', 'CLS', 7), ('Mercedes-Benz', 'E-Class', 8), ('Mercedes-Benz', 'G-Class', 9), ('Mercedes-Benz', 'S-Class', 10), ('Mercedes-Benz', 'SL', 11), ('Mercedes-Benz', 'SLK', 12),
  ('Mercury', 'Capri', 1), ('Mercury', 'Comet', 2), ('Mercury', 'Cougar', 3), ('Mercury', 'Cyclone', 4), ('Mercury', 'Grand Marquis', 5), ('Mercury', 'Marauder', 6),
  ('MG', 'Metro', 1), ('MG', 'MG3', 2), ('MG', 'MG4', 3), ('MG', 'MGA', 4), ('MG', 'MGB', 5), ('MG', 'MGF', 6), ('MG', 'Midget', 7), ('MG', 'T F', 8), ('MG', 'ZR', 9), ('MG', 'ZS', 10),
  ('Mini', 'Clubman', 1), ('Mini', 'Cooper', 2), ('Mini', 'Countryman', 3), ('Mini', 'Jcw', 4), ('Mini', 'Paceman', 5),
  ('Mitsubishi', '3000 GT', 1), ('Mitsubishi', 'Colt', 2), ('Mitsubishi', 'Eclipse', 3), ('Mitsubishi', 'FTO', 4), ('Mitsubishi', 'Galant', 5), ('Mitsubishi', 'Galant VR-4', 6), ('Mitsubishi', 'GTO', 7), ('Mitsubishi', 'Lancer', 8), ('Mitsubishi', 'Lancer Evolution', 9), ('Mitsubishi', 'Mirage', 10), ('Mitsubishi', 'Montero', 11), ('Mitsubishi', 'Pajero', 12),
  ('Nissan', '180SX', 1), ('Nissan', '200SX', 2), ('Nissan', '240SX', 3), ('Nissan', '300ZX', 4), ('Nissan', '350 Z', 5), ('Nissan', '370 Z', 6), ('Nissan', 'Altima', 7), ('Nissan', 'Frontier', 8), ('Nissan', 'GT-R', 9), ('Nissan', 'Maxima', 10), ('Nissan', 'Sentra', 11), ('Nissan', 'Silvia', 12), ('Nissan', 'Skyline', 13), ('Nissan', 'Z', 14),
  ('Oldsmobile', '442', 1), ('Oldsmobile', '88', 2), ('Oldsmobile', '98', 3), ('Oldsmobile', 'Cutlass', 4), ('Oldsmobile', 'Cutlass Supreme', 5), ('Oldsmobile', 'Toronado', 6),
  ('Opel', 'Astra', 1), ('Opel', 'Calibra', 2), ('Opel', 'Corsa', 3), ('Opel', 'GT', 4), ('Opel', 'Insignia', 5), ('Opel', 'Kadett', 6), ('Opel', 'Manta', 7), ('Opel', 'Speedster', 8), ('Opel', 'Vectra', 9),
  ('Peugeot', '106', 1), ('Peugeot', '205', 2), ('Peugeot', '206', 3), ('Peugeot', '207', 4), ('Peugeot', '208', 5), ('Peugeot', '306', 6), ('Peugeot', '308', 7), ('Peugeot', '309', 8), ('Peugeot', '405', 9), ('Peugeot', '406', 10), ('Peugeot', 'RCZ', 11),
  ('Plymouth', 'Barracuda', 1), ('Plymouth', 'Duster', 2), ('Plymouth', 'Fury', 3), ('Plymouth', 'Gtx', 4), ('Plymouth', 'Laser', 5), ('Plymouth', 'Neon', 6), ('Plymouth', 'Prowler', 7), ('Plymouth', 'Road Runner', 8), ('Plymouth', 'Satellite', 9),
  ('Pontiac', 'Fiero', 1), ('Pontiac', 'Fire Bird', 2), ('Pontiac', 'G6', 3), ('Pontiac', 'G8', 4), ('Pontiac', 'Grand Am', 5), ('Pontiac', 'Grand Prix', 6), ('Pontiac', 'Gto', 7), ('Pontiac', 'Solstice', 8), ('Pontiac', 'Sunfire', 9), ('Pontiac', 'Vibe', 10),
  ('Porsche', '356', 1), ('Porsche', '718', 2), ('Porsche', '911', 3), ('Porsche', '914', 4), ('Porsche', '924', 5), ('Porsche', '928', 6), ('Porsche', '944', 7), ('Porsche', '968', 8), ('Porsche', 'Boxster', 9), ('Porsche', 'Cayenne', 10), ('Porsche', 'Cayman', 11), ('Porsche', 'Macan', 12),
  ('Renault', '5', 1), ('Renault', '5 Turbo', 2), ('Renault', '19', 3), ('Renault', 'Alpine', 4), ('Renault', 'Clio', 5), ('Renault', 'Clio V6', 6), ('Renault', 'Laguna', 7), ('Renault', 'Megane', 8), ('Renault', 'Scenic', 9), ('Renault', 'Twingo', 10),
  ('Saab', '9-2X', 1), ('Saab', '9-3', 2), ('Saab', '9-5', 3), ('Saab', '99', 4), ('Saab', '900', 5), ('Saab', '9000', 6),
  ('SEAT', 'Arosa', 1), ('SEAT', 'Ateca', 2), ('SEAT', 'Cordoba', 3), ('SEAT', 'Ibiza', 4), ('SEAT', 'Leon', 5), ('SEAT', 'Toledo', 6),
  ('Škoda', 'Fabia', 1), ('Škoda', 'Favorit', 2), ('Škoda', 'Kodiaq', 3), ('Škoda', 'Octavia', 4), ('Škoda', 'Superb', 5), ('Škoda', 'Yeti', 6),
  ('Subaru', 'Ascent', 1), ('Subaru', 'Baja', 2), ('Subaru', 'Brz', 3), ('Subaru', 'Crosstrek', 4), ('Subaru', 'Forester', 5), ('Subaru', 'Impreza', 6), ('Subaru', 'Legacy', 7), ('Subaru', 'Levorg', 8), ('Subaru', 'Outback', 9), ('Subaru', 'Svx', 10), ('Subaru', 'Wrx', 11),
  ('Suzuki', 'Alto Works', 1), ('Suzuki', 'Cappuccino', 2), ('Suzuki', 'Grand Vitara', 3), ('Suzuki', 'Ignis', 4), ('Suzuki', 'Jimny', 5), ('Suzuki', 'Samurai', 6), ('Suzuki', 'Sidekick', 7), ('Suzuki', 'Swift', 8), ('Suzuki', 'Swift Sport', 9), ('Suzuki', 'SX4', 10), ('Suzuki', 'Vitara', 11),
  ('Toyota', '4-Runner', 1), ('Toyota', '86', 2), ('Toyota', 'Camry', 3), ('Toyota', 'Celica', 4), ('Toyota', 'Corolla', 5), ('Toyota', 'GR86', 6), ('Toyota', 'Gr Corolla', 7), ('Toyota', 'Gr Supra', 8), ('Toyota', 'Gr Yaris', 9), ('Toyota', 'Land Cruiser', 10), ('Toyota', 'MR2', 11), ('Toyota', 'Supra', 12), ('Toyota', 'Tacoma', 13), ('Toyota', 'Tundra', 14),
  ('Vauxhall', 'Astra', 1), ('Vauxhall', 'Calibra', 2), ('Vauxhall', 'Cavalier', 3), ('Vauxhall', 'Corsa', 4), ('Vauxhall', 'Insignia', 5), ('Vauxhall', 'Monaro', 6), ('Vauxhall', 'Nova', 7), ('Vauxhall', 'Vectra', 8), ('Vauxhall', 'VX220', 9), ('Vauxhall', 'VXR8', 10),
  ('Volkswagen', 'Beetle', 1), ('Volkswagen', 'CC', 2), ('Volkswagen', 'Corrado', 3), ('Volkswagen', 'Golf', 4), ('Volkswagen', 'Golf GTI', 5), ('Volkswagen', 'Golf R', 6), ('Volkswagen', 'Jetta', 7), ('Volkswagen', 'Jetta GLI', 8), ('Volkswagen', 'Passat', 9), ('Volkswagen', 'Polo', 10), ('Volkswagen', 'R32', 11), ('Volkswagen', 'Scirocco', 12),
  ('Volvo', '140', 1), ('Volvo', '240', 2), ('Volvo', '740', 3), ('Volvo', '850', 4), ('Volvo', '940', 5), ('Volvo', 'C30', 6), ('Volvo', 'C70', 7), ('Volvo', 'S40', 8), ('Volvo', 'S60', 9), ('Volvo', 'V40', 10), ('Volvo', 'V50', 11), ('Volvo', 'V60', 12), ('Volvo', 'V70', 13)
) as s(make, model, place)
join public.catalog_makes m on lower(m.name) = lower(s.make)
where mo.make_id = m.id
  and lower(mo.name) = lower(s.model)
  and mo.picker_order is distinct from s.place;
-- ---------- end of catalogue seed ----------
