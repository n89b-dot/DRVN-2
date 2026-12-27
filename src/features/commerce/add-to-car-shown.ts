/**
 * "Add to a car" on an order (PRD's parked C-1): hidden for launch.
 *
 * Neil's ruling of 26 December 2026: adding a part belongs in editing the
 * car, not on something just bought and not yet fitted, so the button is
 * hidden and comes back from the garage later. The code, the action and the
 * data (`mod_items.source_order_item_id`) all stay. Turning this on shows
 * the button on a delivered or completed order again.
 */
export const ADD_TO_CAR_SHOWN: boolean = false;
