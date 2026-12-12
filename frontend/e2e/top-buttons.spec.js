import { test, expect } from "@playwright/test";

const plan = {
  recommended_places: Array.from({ length: 12 }, (_, i) => ({ name: `Place ${i}`, category: "Nature", description: "A place to visit." })),
  hotels: [], activities: [], food_spots: [], transportation_options: [], itinerary: [],
};
const prefs = { origin: "Seoul", destination: "Kyoto", start_date: "2027-02-19", end_date: "2027-02-22", group_size: 2, budget: 800, currency: "USD", budget_type: "per_person" };

test.describe("Top buttons on phones", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(([plan, prefs]) => {
      localStorage.setItem("oversees.lang", "en");
      sessionStorage.setItem("currentPlan", JSON.stringify(plan));
      sessionStorage.setItem("currentPrefs", JSON.stringify(prefs));
    }, [plan, prefs]);
    await page.goto("/plan");
    await expect(page.locator(".plan-btn").first()).toBeVisible();
    // What iPhone Safari gets: a page taller than the screen.
    await page.addStyleTag({ content: "body { height: calc(100dvh + 120px) !important; }" });
  });

  test("changing tab never pushes the trip buttons off the top", async ({ page }) => {
    await page.locator(".trip-tab-btn").last().click();
    await page.evaluate(() => window.scrollTo(0, 60));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    const trip = await page.locator(".plan-btn").first().boundingBox();
    const top = await page.locator("button[aria-label]").first().boundingBox();
    expect(trip.y).toBeGreaterThanOrEqual(top.y + top.height);
  });

  test("top buttons scroll away with the page and come back", async ({ page }) => {
    const top = page.locator("button[aria-label]").first();
    await page.locator(".trip-scroll").evaluate((el) => { el.scrollTop = 500; });
    await expect(top).not.toBeInViewport();
    await page.locator(".trip-scroll").evaluate((el) => { el.scrollTop = 0; });
    await expect(top).toBeInViewport();
  });
});
