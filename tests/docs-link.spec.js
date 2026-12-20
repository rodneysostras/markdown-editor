import { test, expect } from "@playwright/test";
import { routeUrl, stubMermaid } from "./helpers.js";
import { startStaticServer } from "./pwa-server.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

test("ícone de documentação abre #/docs.md congelado", async ({ page }) => {
  const errors = collectErrors(page);
  const server = await startStaticServer({ serviceWorker: false });
  try {
    await stubMermaid(page);
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(server.url);
    const link = page.locator("#docs-link");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "#/docs.md");
    await expect(link).toHaveAttribute("aria-label", "Documentação");
    await expect(link).toHaveAttribute("title", "Documentação");
    expect(await link.locator("svg").getAttribute("width")).toBe("16");
    expect(await link.locator("svg").getAttribute("height")).toBe("16");
    expect(await link.locator("svg").getAttribute("aria-hidden")).toBe("true");
    const box = await link.boundingBox();
    expect(Math.abs(box.width - 28)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.height - 28)).toBeLessThanOrEqual(1);
    const share = await page.locator("#share").boundingBox();
    const tasks = await page.locator("#tasks-toggle").boundingBox();
    expect(share.x + share.width).toBeLessThanOrEqual(box.x + 1);
    expect(box.x + box.width).toBeLessThanOrEqual(tasks.x + 1);

    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    await expect(page.locator("#status")).toHaveText("docs.md · Somente leitura");
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "false");
    await expect(page.locator(".cm-heading").first()).toHaveText("Guia de sintaxe Markdown");
    await page.evaluate(() => { location.hash = "#/"; });
    await expect(page.locator(".cm-content")).toHaveAttribute("contenteditable", "true");
    await link.click();
    await expect(page).toHaveURL(routeUrl(server.url, "docs.md"));
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});
