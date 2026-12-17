import { describe, expect, it } from "vitest";

import { cardBrandName, savedCardName } from "./card-brand";

describe("a saved card's brand is its own name, never capitals", () => {
  it("names each network the way it writes itself", () => {
    expect(cardBrandName("visa")).toBe("Visa");
    expect(cardBrandName("mastercard")).toBe("Mastercard");
    expect(cardBrandName("amex")).toBe("American Express");
    expect(cardBrandName("discover")).toBe("Discover");
    expect(cardBrandName("diners")).toBe("Diners Club");
    expect(cardBrandName("jcb")).toBe("JCB");
    expect(cardBrandName("unionpay")).toBe("UnionPay");
    expect(cardBrandName("cartes_bancaires")).toBe("Cartes Bancaires");
  });

  it("reads Stripe's value whatever its case", () => {
    expect(cardBrandName("VISA")).toBe("Visa");
    expect(cardBrandName(" Amex ")).toBe("American Express");
  });

  it("says Card when the network is not known, and words a new one plainly", () => {
    expect(cardBrandName("unknown")).toBe("Card");
    expect(cardBrandName("card")).toBe("Card");
    expect(cardBrandName("")).toBe("Card");
    expect(cardBrandName("new_network")).toBe("New network");
  });

  it("names a saved card's row: the brand and the last four, or Link", () => {
    expect(savedCardName({ kind: "card", brand: "visa", last4: "4242" })).toBe("Visa •••• 4242");
    expect(savedCardName({ kind: "card", brand: "amex", last4: "0005" })).toBe("American Express •••• 0005");
    expect(savedCardName({ kind: "link", brand: "link", last4: "" })).toBe("Link");
  });
});
