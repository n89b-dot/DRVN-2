// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VehicleFilterField } from "./vehicle-filter-field";

const GOLF = { makeId: 4, modelId: 12, make: "Volkswagen", model: "Golf" };
let host: HTMLFormElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ makes: [], models: [], cars: [], year: null })));
  host = document.createElement("form");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

/** The address the form around it makes, as the browser writes it. */
const address = async (props: Parameters<typeof VehicleFilterField>[0]) => {
  await act(async () => root.render(<VehicleFilterField key={JSON.stringify(props)} {...props} />));
  return new URLSearchParams([...new FormData(host)].map(([name, value]) => [name, String(value)])).toString();
};

describe("the vehicle a search form carries", () => {
  it("keeps the address it always had: make, or make and model, and the year", async () => {
    expect(await address({ initial: GOLF, initialYear: "2018", askYear: true })).toBe("vehicle=4-12&vyear=2018");
    expect(await address({ initial: { ...GOLF, modelId: null, model: null }, askYear: true })).toBe("vehicle=4&vyear=");
    expect(await address({ initial: null, askYear: true })).toBe("vyear=");
  });

  it("carries no vehicle and no year from the front door until one is chosen", async () => {
    expect(await address({ initial: null })).toBe("");
    expect(await address({ initial: GOLF })).toBe("vehicle=4-12");
  });
});
