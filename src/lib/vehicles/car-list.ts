import type { CarMatch } from "./search";

/** A make or model the picker offers; the popular ones, by their place, are pills before anything is typed. */
export type ListMake = { id: number; name: string; popular?: number };
export type ListModel = { id: number; name: string; aliases?: string[] | null; popular?: number };

/** Where the car picker reads DRVN's list of cars from. */
export type CarList = {
  makes: () => Promise<ListMake[]>;
  models: (makeId: number) => Promise<ListModel[]>;
  search: (query: string, signal: AbortSignal) => Promise<{ cars: CarMatch[]; year: number | null }>;
};

async function read<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`The list of cars answered ${response.status}`);
  return (await response.json()) as T;
}

/** The list as the app serves it (`/api/vehicles/catalog/*`, public and cached). */
export const servedCarList: CarList = {
  makes: async () => (await read<{ makes: ListMake[] }>("/api/vehicles/catalog/makes")).makes ?? [],
  models: async (makeId) => (await read<{ models: ListModel[] }>(`/api/vehicles/catalog/models?make=${makeId}`)).models ?? [],
  search: (query, signal) => read(`/api/vehicles/catalog/search?q=${encodeURIComponent(query)}`, signal),
};
