"use client";

import { useState } from "react";

import { CarPicker, type CarChoice } from "@/components/commerce";
import { HiddenField } from "@/components/ui";

/** Which listed car the typed words meant: the one car picker, sent by name
 *  with the dialog around it. Typing a car isn't offered here: adding one is
 *  an action of its own. */
export function ListedCarField({ id }: { id: string }) {
  const [car, setCar] = useState<CarChoice | null>(null);
  return (
    <>
      <HiddenField name="list_make" value={car?.make ?? ""} />
      <HiddenField name="list_model" value={car?.model ?? ""} />
      <CarPicker id={id} value={car} onChange={setCar} className="!mb-0" />
    </>
  );
}
