-- Destructive. The second list of cars goes: vehicle_makes and vehicle_models,
-- a copy of the US vPIC list kept for the sell form's old boxes
-- (docs/decisions/one-car-picker.md). Nothing a member made is in them, and
-- the app has read and written neither since its route went; the list of cars
-- is catalog_makes and catalog_models. Their policies, triggers and sequence
-- go with them. No cascade: anything else that still needs one stops this.
drop table public.vehicle_models;
drop table public.vehicle_makes;
