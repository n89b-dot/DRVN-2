"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { Button, FieldError, FieldHint, FormField, Icon, TextField, fieldDescribedBy } from "@/components/ui";
import { cx } from "@/lib/format";
import { useHydrated } from "@/lib/hooks/useHydrated";
import { lessMovement } from "@/lib/motion/less-movement";
import { playLoose } from "@/lib/motion/movement";
import { servedCarList, type CarList, type ListMake, type ListModel } from "@/lib/vehicles/car-list";
import { searchMakes, searchModels, splitTyped, splitYear, type CarMatch } from "@/lib/vehicles/search";

/**
 * The car someone chose: a row of DRVN's list (a make, and its model unless
 * the make alone will do), or the words they typed for a car that is not in
 * it. Never both: a car that is not listed has no ids.
 */
export type CarChoice =
  | { listed: true; makeId: number; make: string; modelId: number | null; model: string | null }
  | { listed: false; make: string; model: string };

/** What the list is offering: a make, a make's model, any of a make, or a whole car found by typing. */
type Offer =
  | { kind: "make"; key: string; label: string; make: ListMake; pill?: boolean }
  | { kind: "any" | "every"; key: string; label: string }
  | { kind: "model"; key: string; label: string; model: ListModel }
  | { kind: "car"; key: string; label: string; car: CarMatch };

/** The car's year, drawn beside the car: one (a member's car), or a first
 *  and a last (what a listing fits). */
export type CarPickerYear =
  | { kind: "one"; value: number | null; onChange: (year: number | null) => void; /** Posts it with the form around it. */ name?: string }
  | { kind: "range"; from: number | null; to: number | null; onChange: (from: number | null, to: number | null) => void };

type Group = { name: string; pills?: boolean; offers: Offer[] };

/** Typing pauses this long before the models are asked for. */
const TYPING_MS = 140;
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
/** A to Z, then the names that start with a number: those are mostly old codes. */
const byName = (a: string, b: string) => Number(/^\d/.test(a)) - Number(/^\d/.test(b)) || collator.compare(a, b);

/** The ones shown first, in their order. */
const byPlace = <T extends { popular?: number }>(all: readonly T[]) => all.filter((one) => one.popular).sort((a, b) => a.popular! - b.popular!);

/**
 * The one way to say which car (Garage, a listing's fitment, the Marketplace,
 * the front door): one field over DRVN's list of cars. Nothing typed, it
 * offers the popular makes, with the rest behind one line; typing finds makes
 * and models together ("evo", "vw golf r", "2013 genesis coupe"). The make
 * chosen stands in the field as a black pill and the list becomes its popular
 * models, the rest again behind one line.
 *
 * The list opens in the page under the field, never over what is below it,
 * so it works the same on a phone with the keyboard up.
 *
 * `layout` is the only thing a page may change about it. "form" is one car
 * with its labels said; "row" is one of several cars in a longer form, on one
 * line (two on a phone), with its labels for screen readers only. How a car
 * is typed, narrowed, chosen, changed and typed by hand is the same in both.
 */
export function CarPicker({
  id,
  label = "Car",
  value,
  onChange,
  anyModel = false,
  unlisted,
  startOpen = false,
  optional,
  hint,
  error,
  layout = "form",
  year,
  onRemove,
  list = servedCarList,
  className,
}: {
  id: string;
  label?: string;
  value: CarChoice | null;
  /** Every choice, the make first and then the model. `year` is one typed with the car ("2013 genesis coupe"), or null. */
  onChange: (choice: CarChoice | null, year: number | null) => void;
  /** A make alone is an answer: the models start with "Any Volkswagen". */
  anyModel?: boolean;
  /** Offers typing a car the list doesn't have. `action` is the line that
   *  opens it ("My car isn’t listed"), `hint` what happens to such a car. */
  unlisted?: { action: string; hint?: ReactNode };
  /** The list is open on the page before the field is pressed, with no
   *  keyboard raised, while no car is chosen (adding a car). */
  startOpen?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  layout?: "form" | "row";
  /** Draws the year beside the car, and fills it when one is typed with the
   *  car. Without it the picker asks for the car alone. */
  year?: CarPickerYear;
  /** Takes the whole row away, one of several. */
  onRemove?: () => void;
  /** Where the cars come from; the app's own list unless an example or a test gives one. */
  list?: CarList;
  /** Layout only. */
  className?: string;
}) {
  /** A choice, and the year typed with it into the year drawn here. */
  function answer(choice: CarChoice | null, typedYear: number | null) {
    onChange(choice, typedYear);
    if (typedYear === null) return;
    if (year?.kind === "one") year.onChange(typedYear);
    else year?.onChange(typedYear, typedYear);
  }

  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [makes, setMakes] = useState<ListMake[] | null>(null);
  const [models, setModels] = useState<{ makeId: number; models: ListModel[] } | null>(null);
  const [failed, setFailed] = useState<"makes" | "models" | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; cars: CarMatch[]; year: number | null; failed?: boolean } | null>(null);
  const [pressed, setPressed] = useState(false);
  const [active, setActive] = useState(-1);
  // Which list shows every one of its names, past the popular ones.
  const [every, setEvery] = useState<string | null>(null);
  // A step back from a chosen car, to change it. What was chosen stays the
  // answer until something else is chosen, and shows again when the list closes.
  const [back, setBack] = useState<"make" | "model" | null>(null);

  // Words typed before the page is live would be lost, so the field takes
  // them only once it can keep them; pressed before that, it opens then.
  const live = useHydrated();
  useEffect(() => {
    if (document.activeElement === inputRef.current) inputRef.current?.click();
  }, []);

  const listed = value?.listed ? value : null;
  const typing = value !== null && !value.listed;
  const step = back ?? (!listed ? "make" : listed.modelId === null ? "model" : "done");
  const chosenMake = step === "make" ? null : listed;
  const open = !typing && (pressed || (startOpen && step !== "done"));
  const words = query.trim();

  useEffect(() => {
    if (makes) return;
    let gone = false;
    list.makes().then(
      (next) => !gone && setMakes(next),
      () => !gone && setFailed("makes"),
    );
    return () => {
      gone = true;
    };
  }, [list, makes, attempt]);

  const modelsOf = step === "model" ? (listed?.makeId ?? null) : null;
  useEffect(() => {
    if (modelsOf === null || models?.makeId === modelsOf) return;
    let gone = false;
    list.models(modelsOf).then(
      (next) => !gone && setModels({ makeId: modelsOf, models: [...next].sort((a, b) => byName(a.name, b.name)) }),
      () => !gone && setFailed("models"),
    );
    return () => {
      gone = true;
    };
  }, [list, modelsOf, models, attempt]);

  // Models across every make, asked for as typing pauses.
  const searching = step === "make" && open && words !== "";
  useEffect(() => {
    if (!searching) return;
    const stop = new AbortController();
    const timer = window.setTimeout(() => {
      list.search(words, stop.signal).then(
        (next) => !stop.signal.aborted && setFound({ query: words, ...next }),
        () => !stop.signal.aborted && setFound({ query: words, cars: [], year: null, failed: true }),
      );
    }, TYPING_MS);
    return () => {
      window.clearTimeout(timer);
      stop.abort();
    };
  }, [list, searching, words]);
  const answered = found?.query === words;

  const groups = useMemo<Group[]>(() => {
    if (step === "model") {
      if (!listed || models?.makeId !== listed.makeId) return [];
      const offer = (model: ListModel, pill = false): Offer => ({ kind: "model", key: `${pill ? "q" : "m"}${model.id}`, label: model.name, model });
      const matching = searchModels(models.models, query);
      const any: Offer[] = anyModel && !words ? [{ kind: "any", key: "any", label: `Any ${listed.make}` }] : [];
      const popular = words ? [] : byPlace(matching);
      const all = matching.map((model) => offer(model));
      if (popular.length) {
        return [
          { name: `Popular ${listed.make} models`, pills: true, offers: [...any, ...popular.map((model) => offer(model, true))] },
          every === listed.make ? { name: `Every ${listed.make} model`, offers: all } : { name: "", offers: [{ kind: "every", key: "every", label: `Show every ${listed.make} model` }] },
        ];
      }
      return any.length + all.length ? [{ name: `${listed.make} models`, offers: [...any, ...all] }] : [];
    }
    if (!makes) return [];
    const offer = (make: ListMake, pill = false): Offer => ({ kind: "make", key: `${pill ? "p" : "k"}${make.id}`, label: make.name, make, pill });
    if (!words) {
      const popular = byPlace(makes);
      const all = { name: "Every make", offers: makes.map((make) => offer(make)) };
      if (!popular.length) return [all];
      return [
        { name: "Popular makes", pills: true, offers: popular.map((make) => offer(make, true)) },
        every === "makes" ? all : { name: "", offers: [{ kind: "every", key: "every", label: "Show every make" }] },
      ];
    }
    const direct = searchMakes(makes, words);
    const makesFound = (direct.length ? direct : searchMakes(makes, splitYear(words).words || words)).slice(0, 8);
    const cars = found?.cars ?? [];
    return [
      ...(makesFound.length ? [{ name: "Makes", offers: makesFound.map((make) => offer(make)) }] : []),
      ...(cars.length ? [{ name: "Cars", offers: cars.map((car): Offer => ({ kind: "car", key: `c${car.modelId}`, label: `${car.make} ${car.model}`, car })) }] : []),
    ];
  }, [step, listed, models, makes, query, words, anyModel, every, found]);

  const offers = useMemo(() => groups.flatMap((group) => group.offers), [groups]);
  // Typing offers its first answer to Enter; a list that was only opened
  // offers nothing until an arrow moves into it.
  const at = active >= 0 && active < offers.length ? active : words && offers.length ? 0 : -1;
  const waiting = !failed && (step === "model" ? models?.makeId !== listed?.makeId : !makes || (searching && !answered));
  const optionId = (key: string) => `${listId}-${key}`;

  function close() {
    setPressed(false);
    setEvery(null);
    setBack(null);
    setQuery("");
    setActive(-1);
  }

  // Pressed or focused away from the picker: it closes, and a car being
  // changed is the car it was.
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!pressed) return;
    const away = (event: Event) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) closeRef.current();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, [pressed]);

  // On a phone the field goes to the top of the screen as it opens, so the
  // list has the room the keyboard leaves, and the list is never taller.
  useEffect(() => {
    if (!pressed) return;
    const view = window.visualViewport;
    const fit = () => rootRef.current?.style.setProperty("--carpick-view", `${Math.round(view?.height ?? window.innerHeight)}px`);
    fit();
    view?.addEventListener("resize", fit);
    const behavior = lessMovement() ? "auto" : "smooth";
    if (window.matchMedia?.("(max-width: 640px)").matches) rootRef.current?.scrollIntoView?.({ block: "start", behavior });
    // Wider, the page moves only as far as it must to show the list.
    else listRef.current?.parentElement?.scrollIntoView?.({ block: "nearest", behavior });
    return () => view?.removeEventListener("resize", fit);
  }, [pressed]);

  // The option the arrows stand on stays in view, inside the list only.
  const activeKey = at >= 0 ? offers[at].key : null;
  useLayoutEffect(() => {
    const box = listRef.current;
    if (!box || active < 0 || activeKey === null) return;
    const row = document.getElementById(`${listId}-${activeKey}`);
    if (!row) return;
    const [a, b] = [row.getBoundingClientRect(), box.getBoundingClientRect()];
    if (a.top < b.top) box.scrollTop -= b.top - a.top + 8;
    else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom + 8;
  }, [active, activeKey, listId]);
  useLayoutEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [step, words]);

  // Choose (DESIGN.md, Movement): the black pill slides into the field from
  // where its make or model was pressed.
  const slideFrom = useRef<DOMRect | null>(null);
  const chosenKey = `${chosenMake?.makeId ?? ""}-${step === "done" ? listed?.modelId : ""}`;
  useLayoutEffect(() => {
    const from = slideFrom.current;
    slideFrom.current = null;
    const pill = [...(boxRef.current?.querySelectorAll<HTMLElement>(".fbtn") ?? [])].at(-1);
    if (!from || !pill) return;
    const to = pill.getBoundingClientRect();
    const spring = getComputedStyle(document.documentElement).getPropertyValue("--ease-spring").trim() || "ease-out";
    playLoose(pill, [{ translate: `${Math.round(from.left - to.left)}px ${Math.round(from.top - to.top)}px` }, { translate: "0 0" }], {
      duration: 520,
      easing: spring,
    });
  }, [chosenKey]);

  function choose(offer: Offer, touched = false) {
    if (offer.kind === "every") {
      // The rest open where the line was, so the arrows go on from there.
      setEvery(step === "model" && listed ? listed.make : "makes");
      setActive(at === offers.indexOf(offer) ? at : -1);
      setPressed(true);
      return;
    }
    slideFrom.current = document.getElementById(optionId(offer.key))?.getBoundingClientRect() ?? null;
    const typedYear = offer.kind === "car" ? (found?.year ?? null) : offer.kind === "make" && words && makes && !searchMakes(makes, words).length ? splitYear(words).year : null;
    setQuery("");
    setActive(-1);
    setBack(null);
    if (offer.kind === "make") {
      setFailed(null);
      setPressed(true);
      answer({ listed: true, makeId: offer.make.id, make: offer.make.name, modelId: null, model: null }, typedYear);
      return;
    }
    setPressed(false);
    if (offer.kind === "car") {
      const { makeId, make, modelId, model } = offer.car;
      answer({ listed: true, makeId, make, modelId, model }, typedYear);
    } else if (listed) {
      const model = offer.kind === "model" ? offer.model : null;
      answer({ listed: true, makeId: listed.makeId, make: listed.make, modelId: model?.id ?? null, model: model?.name ?? null }, null);
    }
    // Done by touch, the keyboard goes; by keyboard or mouse, the field keeps its place.
    if (touched) inputRef.current?.blur();
  }

  function stepBack(to: "make" | "model") {
    setBack(to);
    setQuery("");
    setActive(-1);
    setPressed(true);
    inputRef.current?.focus();
  }

  function clear() {
    answer(null, null);
    setBack(null);
    setQuery("");
    setActive(-1);
    setPressed(true);
    inputRef.current?.focus();
  }

  const typedInto = useRef<"make" | "model" | null>(null);
  function typeIt() {
    const from = splitTyped(makes ?? [], words);
    const choice = chosenMake ? { make: chosenMake.make, model: words } : { make: from.make, model: from.model };
    typedInto.current = choice.make ? "model" : "make";
    close();
    answer({ listed: false, ...choice }, chosenMake ? null : from.year);
  }
  useEffect(() => {
    if (!typing || !typedInto.current) return;
    document.getElementById(`${id}-${typedInto.current}`)?.focus();
    typedInto.current = null;
  }, [typing, id]);
  const returning = useRef(false);
  function useList() {
    returning.current = true;
    if (value && !value.listed) setQuery([value.make, value.model].filter(Boolean).join(" "));
    setPressed(true);
    answer(null, null);
  }
  useEffect(() => {
    if (typing || !returning.current) return;
    returning.current = false;
    inputRef.current?.focus();
  }, [typing]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        if (step === "done") setBack("make");
        setPressed(true);
        return;
      }
      setPressed(true);
      setActive(event.key === "ArrowDown" ? Math.min(at + 1, offers.length - 1) : Math.max(at - 1, 0));
    } else if (event.key === "Enter") {
      if (!open || (!words && at < 0)) return;
      event.preventDefault();
      const offer = offers[at];
      // Cars on screen that answer what was typed a moment ago are not
      // what this Enter means.
      if (offer && !(offer.kind === "car" && !answered)) choose(offer);
    } else if (event.key === "Escape") {
      // Only a press that changes something here is the picker's. A list that
      // is always open has nothing to close, so Escape is the sheet's at once.
      const stays = startOpen && !back && step !== "done";
      if (!words && (stays ? every === null : !pressed)) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Backspace" && query === "" && !event.repeat) {
      if (step === "done") stepBack("model");
      else if (step === "model") stepBack("make");
    }
  }

  const row = layout === "row";
  const beside = Boolean(year || onRemove || row);
  const arrange = (car: ReactNode) =>
    beside ? (
      <div className={cx("carpick-set", row && "carpick-set--row", className)}>
        {car}
        {year ? <Years id={id} label={label} year={year} row={row} /> : null}
        {onRemove ? (
          <Button type="button" variant="ghost" aria-label={`Remove ${label}`} onClick={onRemove}>
            Remove
          </Button>
        ) : null}
      </div>
    ) : (
      car
    );

  if (typing) {
    return arrange(
      <div className={cx("carpick carpick--typed", !beside && className)} role="group" aria-label={label}>
        <div className="carpick__pair">
          <TextField id={`${id}-make`} label="Make" placeholder={row ? "Make" : undefined} value={value.make} maxLength={60} autoComplete="off" error={error} fieldClassName="!mb-0" className="w-full max-w-none" onChange={(event) => answer({ ...value, make: event.target.value }, null)} />
          <TextField id={`${id}-model`} label="Model" placeholder={row ? "Model" : undefined} value={value.model} maxLength={60} autoComplete="off" fieldClassName="!mb-0" className="w-full max-w-none" onChange={(event) => answer({ ...value, model: event.target.value }, null)} />
        </div>
        {unlisted?.hint ? <FieldHint>{unlisted.hint}</FieldHint> : null}
        <button type="button" className="carpick__out" onClick={useList}>
          Choose from the list instead
        </button>
      </div>,
    );
  }

  const chosenName = listed ? [listed.make, listed.model].filter(Boolean).join(" ") : "";
  const placeholder = back ? chosenName : step === "done" ? undefined : step === "model" ? (anyModel ? "Any model" : "Which model?") : "Type a make or model";
  const nothing = words !== "" && !waiting && offers.length === 0 && !failed;

  return arrange(
    <FormField id={id} label={label} optional={optional} hint={hint} error={error} className={beside ? "!mb-0" : className}>
      <div ref={rootRef} className={cx("carpick", open && "is-open")}>
        <div
          ref={boxRef}
          className="carpick__box"
          // The whole box is the field: a press beside the words focuses them.
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            if (step === "done") stepBack("make");
            else inputRef.current?.focus();
          }}
        >
          {chosenMake ? (
            <button type="button" className="fbtn is-on" aria-label={`${chosenMake.make}, change the make`} onClick={() => stepBack("make")}>
              {chosenMake.make}
            </button>
          ) : null}
          {step === "done" && listed?.model ? (
            <button type="button" className="fbtn is-on" aria-label={`${listed.model}, change the model`} onClick={() => stepBack("model")}>
              {listed.model}
            </button>
          ) : null}
          <input
            ref={inputRef}
            id={id}
            className="carpick__input"
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={open && at >= 0 ? optionId(offers[at].key) : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={cx(listed && `${id}-now`, fieldDescribedBy(id, { hint, error })) || undefined}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            placeholder={placeholder}
            value={query}
            readOnly={!live}
            onClick={() => {
              if (step === "done") setBack("make");
              setPressed(true);
            }}
            onFocus={() => step !== "done" && setPressed(true)}
            onChange={(event) => {
              if (step === "done") setBack("make");
              setQuery(event.target.value);
              setActive(-1);
              setPressed(true);
            }}
            onKeyDown={onKeyDown}
          />
          {listed ? (
            <button type="button" className="carpick__clear" aria-label={`Clear ${chosenName}`} onClick={clear}>
              <Icon name="close" className="h-5 w-5" />
            </button>
          ) : null}
        </div>
        {listed ? (
          <span id={`${id}-now`} className="sr-only">
            {`Now ${chosenName}`}
          </span>
        ) : null}
        <span role="status" className="sr-only">
          {nothing ? `Nothing in the list matches ${words}.` : open && words && !waiting ? `${offers.length} to choose from.` : ""}
        </span>
        {open ? (
          // A press here leaves the field focused if it was, and raises no
          // keyboard if it was not. Safari focuses no button it presses: it
          // would move focus out of the picker, which closes it.
          <div className="carpick__panel" onMouseDown={(event) => event.preventDefault()}>
            {failed ? (
              <div className="carpick__note">
                <FieldError>{failed === "makes" ? "The list of cars couldn’t be loaded." : "This make’s models couldn’t be loaded."}</FieldError>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setFailed(null);
                    setAttempt((count) => count + 1);
                  }}
                >
                  Try again
                </Button>
              </div>
            ) : nothing ? (
              <p className="carpick__note">
                {found?.failed && step === "make" ? "The search didn’t answer. Try again, or choose the make first." : `Nothing in the list matches “${words}”.`}
              </p>
            ) : offers.length === 0 ? (
              <p className="carpick__note">{step === "make" && words ? "Looking…" : "Loading…"}</p>
            ) : null}
            <div
              key={step}
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={step === "model" && listed ? `${listed.make} models` : "Makes and models"}
              aria-busy={waiting || undefined}
              className={cx("carpick__list", offers.length === 0 && "is-empty")}
            >
              {groups.map((group) => (
                <div key={group.name} role={group.name ? "group" : "presentation"} aria-label={group.name || undefined} className="carpick__group">
                  {group.name ? (
                    <p aria-hidden="true" className="carpick__head">
                      {group.name}
                    </p>
                  ) : null}
                  <div role="presentation" className={group.pills ? "carpick__pills" : "carpick__rows"}>
                    {group.offers.map((offer) => {
                      const on = offers[at]?.key === offer.key;
                      const now = (offer.kind === "make" && offer.make.id === listed?.makeId) || (offer.kind === "model" && offer.model.id === listed?.modelId);
                      return (
                        <div
                          key={offer.key}
                          id={optionId(offer.key)}
                          role="option"
                          aria-selected={now}
                          className={cx(group.pills ? "fbtn" : "carpick__row", on && "is-active", now && !group.pills && "is-now", offer.kind === "every" && "is-every")}
                          onClick={(event) => choose(offer, (event.nativeEvent as PointerEvent).pointerType === "touch")}
                        >
                          {offer.label}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            {unlisted ? (
              <button type="button" className="carpick__out" onClick={typeIt}>
                {unlisted.action}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </FormField>,
  );
}

const FIRST_YEAR = 1900;
const digits = (typed: string) => Number(typed.replace(/\D/g, "").slice(0, 4)) || null;

/** One year, or a first and a last, typed. */
function Years({ id, label, year, row }: { id: string; label: string; year: CarPickerYear; row: boolean }) {
  if (year.kind === "one") {
    return <YearField id={`${id}-year`} label="Year" said={row ? `${label}, year` : undefined} optional={!row} name={year.name} value={year.value} onChange={year.onChange} />;
  }
  return (
    <>
      <YearField id={`${id}-from`} label="From" said={row ? `${label}, first year` : undefined} value={year.from} onChange={(from) => year.onChange(from, year.to)} />
      {row ? (
        <span aria-hidden="true" className="carpick-set__dash">
          –
        </span>
      ) : null}
      <YearField id={`${id}-to`} label="To" said={row ? `${label}, last year` : undefined} value={year.to} onChange={(to) => year.onChange(year.from, to)} />
    </>
  );
}

function YearField({ id, label, said, optional, name, value, onChange }: { id: string; label: string; said?: string; optional?: boolean; name?: string; value: number | null; onChange: (year: number | null) => void }) {
  // A year the catalogue cannot hold stops the form, in DRVN's words. The
  // form asks every field when it is sent (`useFieldErrors`); this one
  // answers `invalid` and says so on its own line, until the year is changed.
  const last = new Date().getFullYear() + 1;
  const wrong = value !== null && (value < FIRST_YEAR || value > last) ? `Enter a year from ${FIRST_YEAR} to ${last}.` : "";
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    const field = document.getElementById(id);
    if (field instanceof HTMLInputElement) field.setCustomValidity(wrong);
  }, [id, wrong]);
  return (
    <TextField
      id={id}
      label={label}
      aria-label={said}
      optional={optional}
      name={name}
      value={value ?? ""}
      placeholder={said ? label : undefined}
      inputMode="numeric"
      autoComplete="off"
      maxLength={4}
      fieldClassName="!mb-0"
      className="w-full max-w-none"
      error={asked && wrong ? wrong : undefined}
      onInvalid={() => setAsked(true)}
      onChange={(event) => {
        setAsked(false);
        onChange(digits(event.target.value));
      }}
    />
  );
}
