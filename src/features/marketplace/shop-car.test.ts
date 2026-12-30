import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { emptyWayOut } from "./results";
import { shopCar, type GarageChoice } from "./shop-car";

const mine: GarageChoice = { id: "c1", vehicle: "4-12", vyear: "2022", make: "BMW", model: "M4 Competition", photo: null, focal: null };
const alfa = { vehicle: "7-9", make: "Alfa Romeo", model: "Giulia Quadrifoglio" };

describe("the car the parts are for (M-1)", () => {
  it("is nothing until one is asked for: a member's cars are never applied", () => {
    expect(shopCar({}, [mine], null)).toBeNull();
  });
  it("is the member's own only with the same car and year", () => {
    expect(shopCar({ vehicle: "4-12", vyear: "2022" }, [mine], null)).toMatchObject({ name: "2022 BMW M4 Competition", small: "2022 BMW", big: "M4 Competition", whose: "your 2022 BMW M4 Competition", mine });
    expect(shopCar({ vehicle: "4-12", vyear: "2019" }, [mine], { vehicle: "4-12", make: "BMW", model: "M4 Competition" })).toMatchObject({ whose: "a 2019 BMW M4 Competition", mine: null });
  });
  it("names any other car in full", () => {
    expect(shopCar({ vehicle: "7-9", vyear: "2024" }, [mine], alfa)).toMatchObject({ name: "2024 Alfa Romeo Giulia Quadrifoglio", whose: "a 2024 Alfa Romeo Giulia Quadrifoglio" });
    expect(shopCar({ vehicle: "7-9" }, [], alfa)?.whose).toBe("an Alfa Romeo Giulia Quadrifoglio");
    expect(shopCar({ vehicle: "7" }, [], { vehicle: "7", make: "Alfa Romeo", model: null })).toMatchObject({ name: "Alfa Romeo", big: "Alfa Romeo" });
  });
  it("says so when the catalogue doesn't have it, and covers every car at once", () => {
    expect(shopCar({ vehicle: "9-9" }, [mine], null)?.name).toBe("Car not found");
    expect(shopCar({ fit: "1" }, [mine], null)).toMatchObject({ name: "All my cars", whose: "your cars" });
  });
});

describe("the way out of an empty list", () => {
  it("offers to clear filters only when some are on, and keeps the car and the search", () => {
    expect(emptyWayOut({ category: "engine", condition: "used", vehicle: "7-9" })).toMatchObject({ label: "Clear filters", href: "/marketplace/engine?vehicle=7-9" });
    expect(emptyWayOut({ category: "engine", subcategory: "drivetrain" })).toMatchObject({ label: "Clear filters", href: "/marketplace/engine" });
    expect(emptyWayOut({ q: "nothing", vehicle: "7-9" })).toMatchObject({ label: "Shop every part", href: "/marketplace?sort=newest" });
  });
});
