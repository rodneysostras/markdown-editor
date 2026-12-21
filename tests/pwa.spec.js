import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  openEditor,
  replaceDoc,
  readClipboard,
  writeOpfsFile,
  installOpfsDropStub,
  dropFile,
  routeUrl,
  sharedUrl,
} from "./helpers.js";
import { startStaticServer } from "./pwa-server.js";

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if ((msg.location().url || "").includes("offline-probe-")) return;
    errors.push(msg.text());
  });
  return errors;
}

async function waitControlledReady(page) {
  await expect
    .poll(
      async () => {
        try {
          return await page.evaluate(() => {
            const sw = navigator.serviceWorker;
            if (!sw || !sw.controller) return false;
            const nav = performance.getEntriesByType("navigation")[0];
            return (
              nav?.type === "reload" &&
              sessionStorage.getItem("pwa-reloaded") === "1" &&
              Boolean(document.querySelector(".cm-content"))
            );
          });
        } catch {
          return false;
        }
      },
      { timeout: 30000, intervals: [100, 150, 250, 400] },
    )
    .toBe(true);
  await expect(page.locator(".cm-content")).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
}

async function copyViaButton(page) {
  await page.locator("#copy").click();
  await expect(page.locator("#copy")).toHaveText("Copiado", { timeout: 5000 });
  return readClipboard(page);
}

const APP_SHELL_PATHS = [
  "/app/index.html",
  "/app/manifest.webmanifest",
  "/app/icons/icon-192.png",
  "/app/icons/icon-512.png",
  "/app/icons/icon-maskable-512.png",
  "/app/icons/apple-touch-icon.png",
];

test("1. manifest, ícones e tags do head", async ({ page }) => {
  const errors = collectErrors(page);
  const manifest = JSON.parse(
    await readFile(new URL("../dist/manifest.webmanifest", import.meta.url), "utf8"),
  );
  expect(manifest).toEqual({
    id: "./",
    name: "Markdown Editor",
    short_name: "Markdown",
    description: "Editor markdown leve com preview ao vivo para GitHub Issues",
    lang: "pt-BR",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#fffdf7",
    theme_color: "#1e1e1e",
    icons: [
      { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  });

  const iconSpecs = [
    { file: "icon-192.png", width: 192, height: 192 },
    { file: "icon-512.png", width: 512, height: 512 },
    { file: "icon-maskable-512.png", width: 512, height: 512 },
    { file: "apple-touch-icon.png", width: 180, height: 180 },
  ];
  for (const { file, width, height } of iconSpecs) {
    const bytes = await readFile(new URL(`../dist/icons/${file}`, import.meta.url));
    expect([...bytes.subarray(0, 8)], file).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(bytes.readUInt32BE(16), `${file} width`).toBe(width);
    expect(bytes.readUInt32BE(20), `${file} height`).toBe(height);
  }

  const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
  expect(
    html.match(/<link rel="manifest" href="\.\/manifest\.webmanifest">/g),
  ).toHaveLength(1);
  expect(html).toMatch(/<link rel="icon" type="image\/png" href="\.\/icons\/icon-192\.png">/);
  expect(html).toMatch(/<link rel="apple-touch-icon" href="\.\/icons\/apple-touch-icon\.png">/);
  expect(html).toMatch(
    /<meta name="theme-color" content="#fffdf7" media="\(prefers-color-scheme: light\)">/,
  );
  expect(html).toMatch(
    /<meta name="theme-color" content="#1e1e1e" media="\(prefers-color-scheme: dark\)">/,
  );
  expect(html).toMatch(/<meta name="mobile-web-app-capable" content="yes">/);
  expect(html).toMatch(/<meta name="apple-mobile-web-app-capable" content="yes">/);
  expect(html).toMatch(/<meta name="apple-mobile-web-app-title" content="Markdown">/);

  expect(html).not.toMatch(/<script[^>]+\bsrc=/);
  expect(html).not.toMatch(/<link[^>]+rel="stylesheet"/);
  expect(html).not.toMatch(/registerSW\.js/);
  expect(errors).toEqual([]);
});

test("2. SW registra, controla e cacheia shell na subpasta /app/", async ({ page }) => {
  test.setTimeout(60000);
  const errors = collectErrors(page);
  let navigations = 0;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame() && frame.url().startsWith("http://127.0.0.1:")) navigations++;
  });
  const server = await startStaticServer();
  try {
    await page.goto(server.url);
    await waitControlledReady(page);
    await page.waitForTimeout(400);
    expect(navigations).toBe(2);

    const state = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const names = await caches.keys();
      const urls = [];
      for (const name of names) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) urls.push(request.url);
      }
      return {
        scriptURL: navigator.serviceWorker.controller?.scriptURL ?? null,
        scope: reg.scope,
        names,
        urls,
      };
    });
    expect(state.scriptURL).toBeTruthy();
    expect(state.scriptURL.endsWith("/app/sw.js")).toBe(true);
    expect(state.scope.endsWith("/app/")).toBe(true);
    expect(state.names.some((name) => name.startsWith("workbox-precache-v2-"))).toBe(true);
    for (const shellPath of APP_SHELL_PATHS) {
      expect(
        state.urls.some((url) => new URL(url).pathname === shellPath),
        `precache should contain ${shellPath}`,
      ).toBe(true);
    }

    const doc = "# PWA\n\n**forte**\n\nfim";
    await page.locator(".cm-content").click();
    await replaceDoc(page, doc);
    await page.keyboard.press("Control+End");
    await expect(page.locator(".cm-line.cm-heading")).toHaveText("PWA");
    expect(await copyViaButton(page)).toBe(doc);
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});

test("3. editor funciona offline após reload controlado", async ({ page, context }) => {
  test.setTimeout(60000);
  const errors = collectErrors(page);
  const server = await startStaticServer();
  try {
    await page.goto(server.url);
    await waitControlledReady(page);
    await page.locator(".cm-content").click();
    await replaceDoc(page, "# Online\n\n**forte**\n\nfim");
    await page.keyboard.press("Control+End");
    await expect(page.locator(".cm-line.cm-heading")).toHaveText("Online");

    await context.setOffline(true);
    await page.reload({ timeout: 30000 });
    await expect(page.locator(".cm-content")).toBeVisible({ timeout: 30000 });
    await page.locator(".cm-content").click();

    const doc = "# Offline\n\n**forte**\n\n- [ ] tarefa\n\nfim";
    await replaceDoc(page, doc);
    await page.keyboard.press("Control+End");
    await expect(page.locator(".cm-line.cm-heading")).toHaveText("Offline");
    await expect(page.locator(".cm-strong")).toHaveText("forte");
    await expect(page.locator("input.cm-task-checkbox")).toHaveCount(1);
    const offlineProbeFailed = await page.evaluate(async () => {
      try {
        await fetch(`offline-probe-${Date.now()}.txt`, { cache: "no-store" });
        return false;
      } catch {
        return true;
      }
    });
    expect(offlineProbeFailed).toBe(true);
    expect(await copyViaButton(page)).toBe(doc);
    expect(errors).toEqual([]);
  } finally {
    await context.setOffline(false).catch(() => {});
    await server.close();
  }
});

test("4. Mermaid previamente renderizado funciona offline pelo cache do SW", async ({
  page,
  context,
}) => {
  test.setTimeout(120000);
  const errors = collectErrors(page);
  const server = await startStaticServer();
  const doc = "```mermaid\ngraph TD\n  A[Inicio] --> B[Fim]\n```\n\nfim";
  try {
    await page.goto(server.url);
    await waitControlledReady(page);
    await page.locator(".cm-content").click();
    await replaceDoc(page, doc);
    await page.keyboard.press("Control+End");

    const svgs = page.locator(".cm-mermaid-block svg");
    await expect.poll(() => svgs.count(), { timeout: 30000 }).toBe(1);
    const onlineText = await svgs.textContent();
    expect(onlineText).toContain("Inicio");
    expect(onlineText).toContain("Fim");

    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const names = await caches.keys();
            if (!names.includes("mermaid-cdn")) return 0;
            const cache = await caches.open("mermaid-cdn");
            return (await cache.keys()).filter((request) =>
              request.url.startsWith("https://cdn.jsdelivr.net/npm/mermaid@13.0.0/"),
            ).length;
          }),
        { timeout: 15000 },
      )
      .toBeGreaterThan(0);

    await context.setOffline(true);
    await page.reload({ timeout: 30000 });
    await expect(page.locator(".cm-content")).toBeVisible({ timeout: 30000 });
    await page.locator(".cm-content").click();

    await replaceDoc(page, doc);
    await page.keyboard.press("Control+End");
    await expect.poll(() => svgs.count(), { timeout: 20000 }).toBe(1);
    const offlineText = await svgs.textContent();
    expect(offlineText).toContain("Inicio");
    expect(offlineText).toContain("Fim");
    expect(await copyViaButton(page)).toBe(doc);
    expect(errors).toEqual([]);
  } finally {
    await context.setOffline(false).catch(() => {});
    await server.close();
  }
});

test("5. file:// não registra service worker e continua editável", async ({ page }) => {
  const errors = collectErrors(page);
  await openEditor(page);
  expect(
    await page.evaluate(() =>
      navigator.serviceWorker ? navigator.serviceWorker.controller === null : true,
    ),
  ).toBe(true);
  const registrations = await page.evaluate(async () => {
    if (!navigator.serviceWorker?.getRegistrations) return null;
    try {
      return (await navigator.serviceWorker.getRegistrations()).length;
    } catch {
      // file:// has an opaque origin; Chromium rejects listing registrations.
      return null;
    }
  });
  if (registrations !== null) expect(registrations).toBe(0);

  const doc = "# Título\n\n**forte**\n\n- [ ] tarefa\n\nfim";
  await replaceDoc(page, doc);
  await page.keyboard.press("Control+End");
  await expect(page.locator(".cm-line.cm-heading")).toHaveText("Título");
  await expect(page.locator(".cm-strong")).toHaveText("forte");
  await expect(page.locator("input.cm-task-checkbox")).toHaveCount(1);
  expect(await copyViaButton(page)).toBe(doc);
  expect(errors).toEqual([]);
});

test("6. rota local offline reabre o arquivo pelo SW e IndexedDB", async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  const errors = collectErrors(page);
  const server = await startStaticServer();
  const doc = "# Offline\n\n**forte**";
  try {
    await page.goto(server.url);
    await waitControlledReady(page);
    await writeOpfsFile(page, "", "offline.md", doc);
    await installOpfsDropStub(page);
    await dropFile(page, "offline.md", doc);
    await expect.poll(() => page.url()).toBe(routeUrl(server.url, "local/offline.md"));
    await expect(page.locator("#status")).toHaveText("offline.md · Salvo");

    await context.setOffline(true);
    await page.reload({ timeout: 30000 });
    await expect(page.locator(".cm-content")).toBeVisible({ timeout: 30000 });
    await expect(page.locator("#status")).toHaveText("offline.md · Salvo", { timeout: 30000 });
    expect(page.url()).toMatch(/\/app\/#\/local\/offline\.md$/);
    await page.locator(".cm-content").click();
    await page.keyboard.press("Control+Home");
    await expect(page.locator(".cm-strong")).toHaveText("forte", { timeout: 15000 });
    expect(await copyViaButton(page)).toBe(doc);
    expect(errors).toEqual([]);
  } finally {
    await context.setOffline(false).catch(() => {});
    await server.close();
  }
});

test("7. rota compartilhada recarrega offline com LZ-string do cache", async ({ page, context }) => {
  test.setTimeout(90000);
  const errors = collectErrors(page);
  const server = await startStaticServer();
  const doc = "# Offline\n\n**forte**\n\nfim";
  const url = sharedUrl(server.url, doc);
  try {
    await page.goto(server.url);
    await waitControlledReady(page);
    await page.evaluate((hash) => { location.hash = hash; }, new URL(url).hash);
    await expect(page.locator("#status")).toHaveText("Link compartilhado");
    await context.setOffline(true);
    await page.reload({ timeout: 30000 });
    await expect(page.locator(".cm-content")).toBeVisible({ timeout: 30000 });
    await expect(page.locator("#status")).toHaveText("Link compartilhado", { timeout: 30000 });
    await expect(page.locator(".cm-line").first()).toHaveText("# Offline");
    await expect(page.locator(".cm-strong")).toHaveText("forte", { timeout: 15000 });
    expect(await copyViaButton(page)).toBe(doc);
    expect(errors).toEqual([]);
  } finally {
    await context.setOffline(false).catch(() => {});
    await server.close();
  }
});
