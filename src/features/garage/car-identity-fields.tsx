"use client";

import { useEffect, useId, useRef, useState } from "react";

import {
  ComboField,
  type ComboOption,
  FieldRow,
  HiddenField,
  PlainInput,
  Select,
  TextField,
  TextLink,
} from "@/components/ui";

/**
 * Which car this is, the three ways the garage's `createCar` reads it
 * (brief §E): choose it from the DRVN catalogue (year, then a searchable
 * make, then its model), decode a VIN, or type it in. Shared by Add a car
 * (the garage's dialog) and onboarding's car step (7.2). The caller owns
 * the form, its submit button and where it says to switch way.
 */
export type CarIdentityMode = "picker" | "vin" | "manual";

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR + 2 - 1930 }, (_, index) => THIS_YEAR + 1 - index);

type MakeOption = { id: number; name: string };
type ModelOption = { id: number; name: string; aliases?: string[] };

export function CarIdentityFields({
  mode,
  onModeChange,
  load = true,
  onCanSubmit,
}: {
  mode: CarIdentityMode;
  onModeChange: (mode: CarIdentityMode) => void;
  /** Fetch the makes now (a closed dialog waits until it opens). */
  load?: boolean;
  /** Whether what's chosen is enough to submit (a make and a model). */
  onCanSubmit?: (can: boolean) => void;
}) {
  const idBase = useId();
  const [makes, setMakes] = useState<MakeOption[] | null>(null);
  const [models, setModels] = useState<ModelOption[] | null>(null);
  const [makeId, setMakeId] = useState<number | null>(null);
  const [modelId, setModelId] = useState<number | null>(null);
  const modelsFor = useRef<number | null>(null);

  // Makes load once, when first needed: not on page load.
  useEffect(() => {
    if (!load || makes !== null) return;
    let cancelled = false;
    fetch("/api/vehicles/catalog/makes")
      .then((res) => (res.ok ? res.json() : { makes: [] }))
      .then((data) => {
        if (!cancelled) setMakes(data.makes ?? []);
      })
      .catch(() => {
        if (!cancelled) setMakes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [load, makes]);

  // Models follow the chosen make.
  useEffect(() => {
    if (makeId === null || modelsFor.current === makeId) return;
    modelsFor.current = makeId;
    setModels(null);
    let cancelled = false;
    fetch(`/api/vehicles/catalog/models?make=${makeId}`)
      .then((res) => (res.ok ? res.json() : { models: [] }))
      .then((data) => {
        if (!cancelled && modelsFor.current === makeId) setModels(data.models ?? []);
      })
      .catch(() => {
        if (!cancelled && modelsFor.current === makeId) setModels([]);
      });
    return () => {
      cancelled = true;
    };
  }, [makeId]);

  const canSubmit = mode !== "picker" || (makeId !== null && modelId !== null);
  useEffect(() => {
    onCanSubmit?.(canSubmit);
  }, [canSubmit, onCanSubmit]);

  const makeOptions: ComboOption[] = (makes ?? []).map((make) => ({ id: make.id, label: make.name }));
  const modelOptions: ComboOption[] = (models ?? []).map((model) => ({
    id: model.id,
    label: model.name,
    keywords: model.aliases,
  }));
  const manualLink = (
    <TextLink onClick={() => onModeChange("manual")}>Can&rsquo;t find your vehicle? Enter it manually</TextLink>
  );

  return (
    <>
      <HiddenField name="mode" value={mode} />

      {mode === "picker" && (
        <>
          <HiddenField name="catalog_make_id" value={makeId ?? ""} />
          <HiddenField name="catalog_model_id" value={modelId ?? ""} />
          <Select id={`${idBase}-year`} label="Year" name="year" defaultValue="">
            <option value="">Year — optional</option>
            {YEARS.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </Select>
          <ComboField
            id={`${idBase}-make`}
            label="Make"
            options={makeOptions}
            value={makeId}
            loading={load && makes === null}
            placeholder="Search makes…"
            onChange={(option) => {
              setMakeId(option ? Number(option.id) : null);
              setModelId(null);
            }}
            footer={manualLink}
          />
          <ComboField
            id={`${idBase}-model`}
            label="Model"
            options={modelOptions}
            value={modelId}
            disabled={makeId === null}
            loading={makeId !== null && models === null}
            placeholder={makeId === null ? "Pick a make first" : "Search models…"}
            onChange={(option) => setModelId(option ? Number(option.id) : null)}
            footer={manualLink}
          />
        </>
      )}

      {mode === "vin" && (
        <TextField
          id={`${idBase}-vin`}
          label="VIN"
          name="vin"
          required
          minLength={11}
          maxLength={17}
          autoComplete="off"
          spellCheck={false}
          placeholder="17 characters on modern cars"
          className="max-w-none font-mono uppercase"
          hint="Never shown publicly — decoded via the NHTSA register."
        />
      )}

      {mode === "manual" && (
        <FieldRow className="mb-4 !grid-cols-3">
          <label htmlFor={`${idBase}-year-m`} className="sr-only">
            Year
          </label>
          <PlainInput id={`${idBase}-year-m`} name="year" placeholder="Year" inputMode="numeric" />
          <label htmlFor={`${idBase}-make-m`} className="sr-only">
            Make
          </label>
          <PlainInput id={`${idBase}-make-m`} name="make" placeholder="Make" required maxLength={120} />
          <label htmlFor={`${idBase}-model-m`} className="sr-only">
            Model
          </label>
          <PlainInput id={`${idBase}-model-m`} name="model" placeholder="Model" />
        </FieldRow>
      )}
    </>
  );
}
