import { describe, expect, it } from "vitest";

import { namedCar, searchCars, searchMakes, searchModels, splitTyped, splitYear } from "./search";

const makes = [
  { id: 1, name: "Volkswagen" },
  { id: 2, name: "Nissan" },
  { id: 3, name: "Hyundai" },
  { id: 4, name: "Citroën" },
  { id: 5, name: "BMW" },
  { id: 6, name: "Mitsubishi" },
  { id: 7, name: "Mercedes-Benz" },
];
const names = new Map(makes.map((make) => [make.id, make.name]));
const models = [
  { id: 10, make_id: 1, name: "Golf", aliases: ["Rabbit"], popularity_decile: 2 },
  { id: 11, make_id: 1, name: "Golf R", aliases: null, popularity_decile: null },
  { id: 12, make_id: 1, name: "Passat", aliases: null, popularity_decile: 2 },
  { id: 20, make_id: 2, name: "350 Z", aliases: null, popularity_decile: 4 },
  { id: 21, make_id: 2, name: "GT-R", aliases: null, popularity_decile: 5 },
  { id: 22, make_id: 2, name: "Skyline GT R", aliases: null, popularity_decile: 7 },
  { id: 30, make_id: 3, name: "Genesis", aliases: null, popularity_decile: 5 },
  { id: 31, make_id: 3, name: "Genesis Coupe", aliases: null, popularity_decile: null },
  { id: 40, make_id: 4, name: "C2", aliases: null, popularity_decile: 3 },
  { id: 50, make_id: 5, name: "2002", aliases: null, popularity_decile: 9 },
  { id: 60, make_id: 6, name: "Lancer Evolution", aliases: ["Evo"], popularity_decile: 5 },
];
const find = (query: string) => searchCars(names, models, query);
const said = (query: string) => find(query).cars.map((car) => `${car.make} ${car.model}`);

describe("finding a car from what is typed", () => {
  it("does not mind spaces, dashes, capitals or accents", () => {
    expect(said("350z")).toEqual(["Nissan 350 Z"]);
    expect(said("GTR")[0]).toBe("Nissan GT-R");
    expect(said("citroen c2")).toEqual(["Citroën C2"]);
    expect(searchMakes(makes, "citroen").map((make) => make.name)).toEqual(["Citroën"]);
    expect(searchMakes(makes, "mercedes benz").map((make) => make.name)).toEqual(["Mercedes-Benz"]);
  });

  it("knows a make's short names and a model's nickname", () => {
    expect(searchMakes(makes, "vw").map((make) => make.name)).toEqual(["Volkswagen"]);
    expect(said("vw golf")).toEqual(["Volkswagen Golf", "Volkswagen Golf R"]);
    expect(said("evo")).toEqual(["Mitsubishi Lancer Evolution"]);
    expect(said("vw rabbit")).toEqual(["Volkswagen Golf"]);
  });

  it("puts the exact name first, then names that start with it", () => {
    expect(said("genesis")).toEqual(["Hyundai Genesis", "Hyundai Genesis Coupe"]);
    expect(said("golf r")).toEqual(["Volkswagen Golf R"]);
  });

  it("lists a make's models when only the make is typed", () => {
    expect(said("volkswagen")).toEqual(["Volkswagen Golf", "Volkswagen Passat", "Volkswagen Golf R"]);
  });

  it("takes a year typed with the car, unless the words are a car as they stand", () => {
    expect(find("2013 genesis coupe")).toEqual({ cars: [expect.objectContaining({ modelId: 31 })], year: 2013 });
    expect(find("genesis coupe 2013").year).toBe(2013);
    expect(find("bmw 2002")).toEqual({ cars: [expect.objectContaining({ modelId: 50 })], year: null });
    expect(find("2013 nothing here")).toEqual({ cars: [], year: null });
    expect(splitYear("2000gt")).toEqual({ words: "2000gt", year: null });
  });

  it("finds nothing for nothing, and one letter does not match inside words", () => {
    expect(said("")).toEqual([]);
    expect(said(" - ")).toEqual([]);
    expect(said("ss")).toEqual([]);
    // Three letters do, but only where nothing better answers.
    expect(said("ssa")).toEqual(["Volkswagen Passat"]);
    expect(searchModels([{ name: "Levorg" }, { name: "Evo" }], "evo").map((model) => model.name)).toEqual(["Evo"]);
  });

  it("narrows one make's models, the name before a nickname", () => {
    const vw = models.filter((model) => model.make_id === 1);
    expect(searchModels(vw, "golf").map((model) => model.name)).toEqual(["Golf", "Golf R"]);
    expect(searchModels(vw, "rab").map((model) => model.name)).toEqual(["Golf"]);
    expect(searchModels(vw, "").length).toBe(3);
  });

  it("splits a car that is not listed into its make and model", () => {
    expect(splitTyped(makes, "vw scirocco r 2012")).toEqual({ make: "Volkswagen", model: "scirocco r", year: 2012 });
    expect(splitTyped(makes, "mercedes benz 190 E")).toEqual({ make: "Mercedes-Benz", model: "190 E", year: null });
    expect(splitTyped(makes, "Autozam AZ-1")).toEqual({ make: "Autozam", model: "AZ-1", year: null });
    expect(splitTyped(makes, "")).toEqual({ make: "", model: "", year: null });
  });
});

describe("the car a VIN names", () => {
  const named = (make: string, model: string | null) => namedCar(names, models, make, model);
  it("is the listed car when the make and model both name it", () => {
    expect(named("NISSAN", "350Z")).toMatchObject({ makeId: 2, modelId: 20, model: "350 Z" });
    expect(named("Volkswagen", "Rabbit")).toMatchObject({ modelId: 10, model: "Golf" });
  });
  it("is the make alone when the list names the model another way, never a near one", () => {
    expect(named("BMW", "328i")).toEqual({ makeId: 5, make: "BMW", modelId: null, model: null });
    expect(named("Volkswagen", "Golf R32")).toMatchObject({ modelId: null });
    expect(named("BMW", null)).toMatchObject({ modelId: null });
  });
  it("is nothing when the make isn't listed", () => {
    expect(named("Messerschmitt", "KR200")).toBeNull();
    expect(named("", "Golf")).toBeNull();
  });
});
