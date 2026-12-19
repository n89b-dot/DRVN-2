"use client";

import { useState } from "react";

import { CarPicker, type CarChoice, type CarPickerYear } from "@/components/commerce";
import type { CarList } from "@/lib/vehicles/car-list";
import { searchCars } from "@/lib/vehicles/search";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/CarPicker", component: CarPicker } satisfies ExampleMeta;

const POPULAR = ["Audi", "BMW", "Ford", "Honda", "Hyundai", "Mitsubishi", "Nissan", "Subaru", "Toyota", "Volkswagen"];
const MAKES = ["Alfa Romeo", ...POPULAR, "Lancia", "Mini", "Volvo"].sort().map((name, index) => ({ id: index + 1, name, popular: POPULAR.indexOf(name) + 1 || undefined }));
const idOf = (name: string) => MAKES.find((make) => make.name === name)!.id;
const MODELS = (
  [
    ["Alfa Romeo", ["4C", "Giulia", "Giulia Quadrifoglio", "Stelvio"]],
    ["Hyundai", ["Elantra N", "Genesis", "Genesis Coupe", "Veloster N"]],
    ["Mitsubishi", ["3000GT", "Lancer Evolution"]],
    ["Nissan", ["240SX", "350Z", "GT-R", "Silvia"]],
    ["Volkswagen", ["Golf", "Golf GTI", "Golf R", "Jetta", "Passat", "Scirocco", "Caddy", "Fox", "Up", "181"]],
  ] as const
).flatMap(([make, names]) => names.map((name, index) => ({ make_id: idOf(make), name, popular: make === "Volkswagen" && index < 6 ? index + 1 : undefined, aliases: name === "Lancer Evolution" ? ["Evo"] : null })))
  .map((model, index) => ({ ...model, id: index + 1 }));

const list: CarList = {
  makes: async () => MAKES,
  models: async (makeId) => MODELS.filter((model) => model.make_id === makeId),
  search: async (query) => searchCars(new Map(MAKES.map((make) => [make.id, make.name])), MODELS, query),
};

function Pick({ id, initial = null, ...rest }: { id: string; initial?: CarChoice | null; startOpen?: boolean; anyModel?: boolean; error?: string; unlisted?: { action: string; hint?: string } }) {
  const [car, setCar] = useState<CarChoice | null>(initial);
  return <CarPicker id={id} value={car} onChange={setCar} list={list} {...rest} />;
}

const car = (make: string, model: string): CarChoice => ({ listed: true, makeId: idOf(make), make, modelId: MODELS.find((each) => each.name === model)!.id, model });

/** One car and its year, as Garage asks for it. */
function WithYear() {
  const [value, setValue] = useState<CarChoice | null>(car("Hyundai", "Genesis Coupe"));
  const [year, setYear] = useState<number | null>(2013);
  return <CarPicker id="ex-car-year" value={value} onChange={setValue} list={list} unlisted={unlisted} year={{ kind: "one", value: year, onChange: setYear }} />;
}

/** Several cars in one form, as a listing's fitment asks for them. */
function Rows() {
  const [rows, setRows] = useState<{ key: number; car: CarChoice | null; from: number | null; to: number | null }[]>([
    { key: 1, car: car("Volkswagen", "Golf R"), from: 2012, to: 2019 },
    { key: 2, car: car("Alfa Romeo", "Giulia Quadrifoglio"), from: 2016, to: null },
    { key: 3, car: { listed: false, make: "Autozam", model: "AZ-1" }, from: 1992, to: 1994 },
    { key: 4, car: null, from: null, to: null },
  ]);
  const set = (key: number, next: Partial<(typeof rows)[number]>) => setRows((all) => all.map((row) => (row.key === key ? { ...row, ...next } : row)));
  return (
    <div className="grid gap-4">
      {rows.map((row, index) => {
        const year: CarPickerYear = { kind: "range", from: row.from, to: row.to, onChange: (from, to) => set(row.key, { from, to }) };
        return (
          <CarPicker
            key={row.key}
            id={`ex-car-row-${row.key}`}
            label={`Car ${index + 1}`}
            layout="row"
            value={row.car}
            onChange={(next) => set(row.key, { car: next })}
            year={year}
            onRemove={() => setRows((all) => all.filter((each) => each.key !== row.key))}
            list={list}
            unlisted={unlisted}
          />
        );
      })}
    </div>
  );
}

const unlisted = { action: "My car isn’t listed", hint: "Type it as you would say it." };

export const Default: Example = {
  name: "Closed, nothing chosen",
  render: () => <Pick id="ex-car-empty" unlisted={unlisted} />,
};

export const Open: Example = {
  name: "Open on the page before it is pressed",
  render: () => <Pick id="ex-car-open" startOpen unlisted={unlisted} />,
};

export const Chosen: Example = {
  name: "A car with a long name",
  render: () => (
    <Pick id="ex-car-long" initial={{ listed: true, makeId: idOf("Alfa Romeo"), make: "Alfa Romeo", modelId: MODELS.find((model) => model.name === "Giulia Quadrifoglio")!.id, model: "Giulia Quadrifoglio" }} unlisted={unlisted} />
  ),
};

export const MakeAlone: Example = {
  name: "A make alone will do",
  render: () => <Pick id="ex-car-make" anyModel initial={{ listed: true, makeId: idOf("Volkswagen"), make: "Volkswagen", modelId: null, model: null }} />,
};

export const NotListed: Example = {
  name: "Not listed, typed by hand",
  render: () => <Pick id="ex-car-typed" initial={{ listed: false, make: "Autozam", model: "AZ-1" }} unlisted={unlisted} />,
};

export const WithError: Example = {
  name: "With an error",
  render: () => <Pick id="ex-car-error" error="Choose the car this is." unlisted={unlisted} />,
};

export const CarAndYear: Example = {
  name: "With its year, in a form",
  render: () => <WithYear />,
};

export const SeveralRows: Example = {
  name: "Several in one form, as rows with a first and last year",
  render: () => <Rows />,
};
