/**
 * Finding a car in DRVN's list from what a person types: plain rules, the
 * same on the server (models, `/api/vehicles/catalog/search`) and in the
 * browser (makes, which the picker already holds).
 *
 * - Spaces, dashes, capitals and accents do not matter: "350z" finds
 *   "350 Z", "citroen" finds "Citroën", "gtr" finds "GT-R".
 * - A make answers to its short names ("vw", "chevy"), a model to its
 *   aliases ("rabbit") and to its make in front of it ("vw golf").
 * - A year typed with the car ("2013 genesis coupe") is taken as the year,
 *   but only when the words find nothing as they stand: a 2002 and a 2008
 *   are also cars.
 */

/** Short names people use for a make. Never shown. */
const MAKE_NICKNAMES: Record<string, string[]> = {
  "Alfa Romeo": ["alfa"],
  "Aston Martin": ["aston"],
  BMW: ["bimmer", "beemer", "beamer"],
  Cadillac: ["caddy"],
  Chevrolet: ["chevy"],
  "De Lorean": ["dmc"],
  Lamborghini: ["lambo"],
  "Land Rover": ["range rover", "landy"],
  "Mercedes-Benz": ["merc", "benz", "amg"],
  Mitsubishi: ["mitsu"],
  Oldsmobile: ["olds"],
  Subaru: ["subie", "scooby"],
  Volkswagen: ["vw", "volkswagon"],
};

export type SearchMake = { id: number; name: string };
export type SearchModel = { id: number; make_id: number; name: string; aliases?: string[] | null; popularity_decile?: number | null };
export type CarMatch = { makeId: number; make: string; modelId: number; model: string };

/** Letters and digits only, lower case, no accents: how names are compared. */
export function compact(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

const words = (value: string) => value.split(/[\s\-/]+/).map(compact).filter(Boolean);

const makeNames = (make: string) => [make, ...(MAKE_NICKNAMES[make] ?? [])].map(compact);

/** The rank of letters found inside a word ("evo" in Levorg): an answer only
 *  when there is no better one. */
const INSIDE = 3;

/** Lower is better; null is no match. */
function rankName(name: string, typed: string): number | null {
  const plain = compact(name);
  if (!plain) return null;
  if (plain === typed) return 0;
  if (plain.startsWith(typed)) return 1;
  if (words(name).some((word) => word.startsWith(typed))) return 2;
  // Inside a word only once there is enough to go on: "r" is in most names.
  if (typed.length >= 3 && plain.includes(typed)) return INSIDE;
  return null;
}

/** The makes that match, best first; the order given decides a tie. */
export function searchMakes<T extends SearchMake>(makes: readonly T[], query: string): T[] {
  const typed = compact(query);
  if (!typed) return [...makes];
  return makes
    .flatMap((make) => {
      const ranks = [rankName(make.name, typed)];
      for (const nickname of (MAKE_NICKNAMES[make.name] ?? []).map(compact)) {
        ranks.push(nickname === typed ? 0 : nickname.startsWith(typed) ? 1 : null);
      }
      const best = ranks.filter((rank): rank is number => rank !== null);
      return best.length ? [{ make, rank: Math.min(...best) }] : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .filter(({ rank }, _, [best]) => rank < INSIDE || best.rank >= INSIDE)
    .map(({ make }) => make);
}

/** One make's models that match, best first. */
export function searchModels<T extends { name: string; aliases?: string[] | null }>(models: readonly T[], query: string): T[] {
  const typed = compact(query);
  if (!typed) return [...models];
  return models
    .flatMap((model) => {
      const own = rankName(model.name, typed);
      const others = (model.aliases ?? []).map((alias) => rankName(alias, typed)).filter((rank): rank is number => rank !== null);
      // An alias ranks just under the same match on the name itself.
      const ranks = [...(own === null ? [] : [own]), ...others.map((rank) => rank + 0.5)];
      return ranks.length ? [{ model, rank: Math.min(...ranks) }] : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .filter(({ rank }, _, [best]) => rank < INSIDE || best.rank >= INSIDE)
    .map(({ model }) => model);
}

const YEAR = /(?:^|\s)(19[0-9]\d|20[0-4]\d)(?=\s|$)/;

/** The words without a year typed among them, and that year. */
export function splitYear(query: string): { words: string; year: number | null } {
  const found = YEAR.exec(query);
  if (!found) return { words: query.trim(), year: null };
  return { words: query.replace(YEAR, " ").replace(/\s+/g, " ").trim(), year: Number(found[1]) };
}

function findCars(makes: ReadonlyMap<number, string>, models: readonly SearchModel[], query: string, limit: number): CarMatch[] {
  const typed = compact(query);
  if (!typed) return [];
  const prefixes = new Map([...makes].map(([id, name]) => [id, makeNames(name)]));
  const found: { match: CarMatch; rank: number; popular: number }[] = [];
  for (const model of models) {
    const make = makes.get(model.make_id);
    if (make === undefined) continue;
    let rank: number | null = null;
    const take = (next: number | null, over = 0) => {
      if (next !== null && (rank === null || next + over < rank)) rank = next + over;
    };
    take(rankName(model.name, typed));
    for (const alias of model.aliases ?? []) take(rankName(alias, typed), 0.5);
    for (const name of prefixes.get(model.make_id) ?? []) {
      // "vw golf": the make, then its model. The make alone lists the make's
      // models after everything that matched by its own name.
      if (typed === name) take(4);
      else if (typed.startsWith(name)) {
        const rest = typed.slice(name.length);
        take(rankName(model.name, rest), 0.25);
        for (const alias of model.aliases ?? []) take(rankName(alias, rest), 0.75);
      }
    }
    if (rank !== null) {
      found.push({ match: { makeId: model.make_id, make, modelId: model.id, model: model.name }, rank, popular: model.popularity_decile ?? 11 });
    }
  }
  return found
    .sort((a, b) => a.rank - b.rank || a.popular - b.popular || a.match.model.length - b.match.model.length || a.match.model.localeCompare(b.match.model))
    .filter(({ rank }, _, [best]) => Math.floor(rank) !== INSIDE || Math.floor(best.rank) === INSIDE)
    .slice(0, limit)
    .map(({ match }) => match);
}

/** Models across every make, with the year when one was typed. */
export function searchCars(
  makes: ReadonlyMap<number, string>,
  models: readonly SearchModel[],
  query: string,
  limit = 20,
): { cars: CarMatch[]; year: number | null } {
  const asTyped = findCars(makes, models, query, limit);
  if (asTyped.length) return { cars: asTyped, year: null };
  const { words: rest, year } = splitYear(query);
  if (year === null || !rest) return { cars: [], year: null };
  const cars = findCars(makes, models, rest, limit);
  return { cars, year: cars.length ? year : null };
}

/**
 * What was typed, split into a make and a model for the boxes a car that is
 * not listed is typed into: the make when the words start with one the list
 * knows, otherwise the first word.
 */
export function splitTyped(makes: readonly SearchMake[], query: string): { make: string; model: string; year: number | null } {
  const { words: rest, year } = splitYear(query);
  const parts = rest.split(/\s+/).filter(Boolean);
  for (let count = Math.min(parts.length, 4); count > 0; count -= 1) {
    const front = compact(parts.slice(0, count).join(" "));
    const make = makes.find((each) => makeNames(each.name).includes(front));
    if (make) return { make: make.name, model: parts.slice(count).join(" "), year };
  }
  return { make: parts[0] ?? "", model: parts.slice(1).join(" "), year };
}

/**
 * The listed car a make and model name, when both name it exactly (spaces,
 * dashes, capitals and other names aside). The make alone when only it does.
 */
export function namedCar<T extends SearchModel>(
  makes: ReadonlyMap<number, string>,
  models: readonly T[],
  make: string,
  model: string | null,
): { makeId: number; make: string; modelId: number | null; model: string | null } | null {
  const front = compact(make);
  const found = [...makes].find(([, name]) => compact(name) === front) ?? [...makes].find(([, name]) => makeNames(name).includes(front));
  if (!front || !found) return null;
  const typed = compact(model ?? "");
  const own = typed ? models.filter((each) => each.make_id === found[0]) : [];
  const match = own.find((each) => compact(each.name) === typed) ?? own.find((each) => each.aliases?.some((alias) => compact(alias) === typed));
  return { makeId: found[0], make: found[1], modelId: match?.id ?? null, model: match?.name ?? null };
}
