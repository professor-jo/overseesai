import { test, expect } from "@playwright/test";

// Without the city in the link, Google Maps searches near the visitor instead.
const spot = (name, extra) => ({ name, why_popular: "", description: "", ...extra });
const open = async (page, plan, prefs) => {
  await page.addInitScript(([plan, prefs]) => {
    localStorage.setItem("oversees.lang", "en");
    sessionStorage.setItem("currentPlan", JSON.stringify(plan));
    sessionStorage.setItem("currentPrefs", JSON.stringify(prefs));
  }, [{ itinerary: [], transportation_options: [], ...plan }, { origin: "Seoul", start_date: "2027-03-23", end_date: "2027-03-27", group_size: 2, budget: 900, currency: "USD", ...prefs }]);
  await page.goto("/plan");
};
const queries = (page) => page.locator("a[href*='google.com/maps']").evaluateAll((els) => els.map((a) => new URL(a.href).searchParams.get("query")));

test("every place link searches in the destination", async ({ page }) => {
  await open(page, {
    recommended_places: [spot("Old Mill", { neighborhood: "Trastevere" })],
    hotels: [spot("Grand Hotel", { location: "Monti" })],
    activities: [spot("Cooking Class")],
    food_spots: [spot("Tonnarello", { neighborhood: "Trastevere" }), spot("Roscioli", { neighborhood: "Centro, Rome" })],
  }, { destination: "Rome" });
  await expect.poll(() => queries(page)).toEqual(["Old Mill Trastevere Rome"]);
  await page.getByRole("button", { name: "Hotels", exact: true }).click();
  await expect.poll(() => queries(page)).toEqual(["Grand Hotel Monti Rome"]);
  await page.getByRole("button", { name: "Experiences", exact: true }).click();
  await expect.poll(() => queries(page)).toEqual(["Cooking Class Rome"]);
  await page.getByRole("button", { name: "Food", exact: true }).click();
  await expect.poll(() => queries(page)).toEqual(["Tonnarello Trastevere Rome", "Roscioli Centro, Rome"]);
});

test("a multi-city trip uses each place's own city", async ({ page }) => {
  await open(page, {
    hotels: [], activities: [], recommended_places: [],
    food_spots: [spot("Tonnarello", { neighborhood: "Trastevere", city: "Rome" }), spot("Mario", { neighborhood: "San Lorenzo", city: "Florence" })],
  }, { destination: "Rome → Florence", destinations: ["Rome", "Florence"] });
  await page.getByRole("button", { name: "Food", exact: true }).click();
  await expect.poll(() => queries(page)).toEqual(["Tonnarello Trastevere Rome", "Mario San Lorenzo Florence"]);
});
