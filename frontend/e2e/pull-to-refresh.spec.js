import { test, expect } from "@playwright/test";

// Dispatches real TouchEvents so it runs the same on every device profile.
async function swipe(page, selector, dy, { dx = 0, release = true } = {}) {
  await page.evaluate(({ selector, dy, dx, release }) => {
    const el = document.querySelector(selector);
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = Math.max(r.top + 5, 5);
    const fire = (type, cx, cy) => {
      const touch = { identifier: 1, target: el, clientX: cx, clientY: cy };
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "touches", { value: type === "touchend" ? [] : [touch] });
      el.dispatchEvent(ev);
    };
    fire("touchstart", x, y);
    for (let i = 1; i <= 10; i++) fire("touchmove", x + (dx * i) / 10, y + (dy * i) / 10);
    if (release) fire("touchend", x + dx, y + dy);
  }, { selector, dy, dx, release });
}
const HINT = /Release to go to the map|Pull to reload/;

test.describe("Pull to refresh", () => {
  test.beforeEach(async ({ page }) => { await page.goto("/auth"); await expect(page.locator("h1, button").first()).toBeVisible(); });

  test("a long pull reloads at the map", async ({ page }) => {
    await swipe(page, "#root > div", 200);
    await expect(page).toHaveURL(/:\d+\/$/);
    await expect(page.locator("[data-map-zoom]")).toBeVisible();
  });
  test("a short pull does nothing", async ({ page }) => {
    await swipe(page, "#root > div", 60);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.getByText(HINT)).toHaveCount(0);
  });
  test("a sideways swipe does nothing", async ({ page }) => {
    await swipe(page, "#root > div", 100, { dx: 200 });
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/auth$/);
  });
  test("dragging the map is not a pull", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-map-zoom] svg").first()).toBeVisible();
    await swipe(page, "[data-map-zoom] svg", 300, { release: false });
    await expect(page.getByText(HINT)).toHaveCount(0);
  });
});
