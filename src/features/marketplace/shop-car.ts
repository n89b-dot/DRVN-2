import type { CarFocal } from "@/lib/cars/focal";
import type { ListingFilters } from "@/lib/marketplace/state";

/** One of the member's cars, as a car to shop for. */
export type GarageChoice = {
  id: string;
  /** "<make id>" or "<make id>-<model id>": the address's `vehicle`. */
  vehicle: string;
  /** The address's `vyear`; empty when the car has no year. */
  vyear: string;
  make: string;
  model: string | null;
  photo: string | null;
  focal: CarFocal | null;
};

/** The car in use, in the words the page needs. */
export type ShopCar = {
  /** "2022 BMW M4 Competition", or "All my cars". */
  name: string;
  /** The same in two parts, the first drawn smaller: "2022 BMW", "M4 Competition". */
  small: string;
  big: string;
  /** Inside a sentence: "your 2022 BMW M4 Competition", "a 2024 …", "your cars". */
  whose: string;
  /** The member's own, so its own photo can stand for it. */
  mine: GarageChoice | null;
};

export type PickedCar = { vehicle: string; make: string; model: string | null };

const words = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" ");

export function carWords(car: { vyear?: string; make: string; model: string | null }): Pick<ShopCar, "name" | "small" | "big"> {
  const name = words(car.vyear, car.make, car.model);
  return car.model ? { name, small: words(car.vyear, car.make), big: car.model } : { name, small: car.vyear ?? "", big: car.make };
}

/**
 * The car an address asks for. `picked` is what the address's car is called,
 * from the catalogue; null for one the catalogue no longer has. Null when no
 * car is asked for.
 */
export function shopCar(filters: ListingFilters, garage: readonly GarageChoice[], picked: PickedCar | null): ShopCar | null {
  if (filters.fit === "1") return { name: "All my cars", small: "", big: "All my cars", whose: "your cars", mine: null };
  if (!filters.vehicle) return null;
  const mine = garage.find((car) => car.vehicle === filters.vehicle && car.vyear === (filters.vyear ?? "")) ?? null;
  if (mine) {
    const named = carWords(mine);
    return { ...named, whose: `your ${named.name}`, mine };
  }
  if (!picked || picked.vehicle !== filters.vehicle) {
    return { name: "Car not found", small: "", big: "Car not found", whose: "that car", mine: null };
  }
  const named = carWords({ ...picked, vyear: filters.vyear });
  return { ...named, whose: `${/^[aeiou]/i.test(named.name) ? "an" : "a"} ${named.name}`, mine: null };
}
