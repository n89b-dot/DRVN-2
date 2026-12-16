import { describe, expect, it } from "vitest";

import { cardDeliveryLabel } from "./delivery";

describe("the shipping line on a part card", () => {
  it("says the cost, or pickup, in a few words", () => {
    expect(cardDeliveryLabel({ shipping_mode: "flat", shipping_cents: 4500 })).toBe("$45 shipping");
    expect(cardDeliveryLabel({ shipping_mode: "flat", shipping_cents: 4550 })).toBe("$45.50 shipping");
    expect(cardDeliveryLabel({ shipping_mode: "flat", shipping_cents: 0 })).toBe("Free shipping");
    expect(cardDeliveryLabel({ shipping_mode: "pickup_only", shipping_cents: null })).toBe("Pickup only");
    expect(cardDeliveryLabel({ shipping_mode: "drvn", shipping_cents: null })).toBe("Shipping at checkout");
    expect(cardDeliveryLabel({ shipping_mode: "flat", shipping_cents: 28000, allows_collection: true })).toBe("$280 shipping · or pickup");
  });

  it("says nothing when the listing gives no delivery details", () => {
    expect(cardDeliveryLabel({})).toBeNull();
    expect(cardDeliveryLabel({ shipping_mode: "flat", shipping_cents: null })).toBeNull();
    expect(cardDeliveryLabel({ allows_collection: true })).toBe("Pickup available");
  });
});
