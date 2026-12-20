import { randomUUID } from "node:crypto";
import { fixtureAdmin } from "./fixtures";
import { expect, test } from "@playwright/test";

import { cleanupE2eUsers, makeUser, signUp } from "./helpers";

/**
 * Add a car: the car picker, the VIN that fills it in, and a car that isn't
 * listed. The picker creates its own catalog fixture, so all paths must work on
 * an empty disposable project.
 */

test.describe("Add Car", () => {
  const makeName = `Fixture ${randomUUID()}`;
  let makeId: number;
  test.beforeAll(async () => {
    const admin = fixtureAdmin();
    const make = await admin.from("catalog_makes").insert({ name: makeName, source: "e2e", popularity_decile: 1 }).select("id").single();
    if (make.error) throw make.error;
    makeId = make.data.id;
    const model = await admin.from("catalog_models").insert({ make_id: makeId, name: "Test Coupe", source: "e2e" });
    if (model.error) throw model.error;
  });
  test.afterAll(async () => {
    await cleanupE2eUsers();
    if (makeId) { const result = await fixtureAdmin().from("catalog_makes").delete().eq("id", makeId); if (result.error) throw result.error; }
  });

  test("a car that isn't listed is typed by hand and saved as its words", async ({ page }) => {
    const user = makeUser("addcar-manual", Date.now());
    await signUp(page, user);
    await page.goto("/garage");
    await page.getByRole("button", { name: /add a car/i }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "My car isn’t listed" }).click();
    await dialog.getByLabel("Make", { exact: true }).fill("Zzlada");
    await dialog.getByLabel("Model", { exact: true }).fill("Niva");
    await dialog.getByLabel(/^Year/).fill("1987");
    await dialog.getByRole("button", { name: /add to garage/i }).click();
    await expect(page).toHaveURL(/\/garage\/[\w-]+\/edit/);
    await expect(page.getByLabel("Make", { exact: true })).toHaveValue("Zzlada");
    await expect(page.getByLabel("Model", { exact: true })).toHaveValue("Niva");
    await expect(page.getByText("1987 Zzlada Niva").first()).toBeVisible();
    const { data } = await fixtureAdmin().from("cars").select("catalog_make_id, catalog_model_id, identity_source").eq("id", page.url().split("/").at(-2)!).single().throwOnError();
    expect(data).toEqual({ catalog_make_id: null, catalog_model_id: null, identity_source: "manual" });

    // Changed to a listed car on its Manage page, it takes that car's ids.
    await page.getByRole("button", { name: "Choose from the list instead" }).click();
    await page.getByRole("combobox", { name: "Car" }).fill(`${makeName} Test Coupe`);
    await page.getByRole("option", { name: `${makeName} Test Coupe` }).click();
    await page.getByRole("button", { name: "Save changes" }).first().click();
    await expect(page.getByText("Saved.").first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Test Coupe, change the model" })).toBeVisible();
  });

  test("a VIN that will not read explains itself, with the picker still there", async ({ page }) => {
    const user = makeUser("addcar-vin", Date.now());
    await signUp(page, user);
    await page.goto("/garage");
    await page.getByRole("button", { name: /add a car/i }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Use the VIN instead" }).click();
    await dialog.getByLabel(/^VIN/).fill("XXXXXXXXXXX");
    await dialog.getByRole("button", { name: "Fill in the car" }).click();
    await expect(dialog.getByRole("alert")).toContainText(/Nothing was found for that VIN|can't be looked up/);
    await expect(dialog.getByRole("combobox", { name: "Car" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /add to garage/i })).toBeDisabled();
  });

  test("the picker adds its listed car", async ({ page }) => {
    const user = makeUser("addcar-picker", Date.now());
    await signUp(page, user);
    await page.goto("/garage");
    await page.getByRole("button", { name: /add a car/i }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: "Car" }).fill(makeName);
    await dialog.getByRole("option", { name: makeName, exact: true }).click();
    await dialog.getByRole("option", { name: "Test Coupe" }).click();
    await dialog.getByRole("button", { name: /add to garage/i }).click();
    await expect(page).toHaveURL(/\/garage\/[\w-]+\/edit/);
    await expect(page.getByRole("button", { name: `${makeName}, change the make` })).toBeVisible();
    await expect(page.getByRole("button", { name: "Test Coupe, change the model" })).toBeVisible();
  });
});
