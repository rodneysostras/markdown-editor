import net from "node:net";
import { expect, test } from "@playwright/test";
import { createServer } from "vite";

let vite;
let fixtureUrl;

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

test.beforeAll(async () => {
  const port = await freePort();
  vite = await createServer({
    root: process.cwd(),
    server: { port, strictPort: true },
    logLevel: "error",
  });
  await vite.listen();
  fixtureUrl = `http://localhost:${port}/tests/fixtures/embed.html`;
});

test.afterAll(async () => {
  await vite?.close();
});

test("1. monta isolado sem alterar URL, body ou registrar PWA", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  const slot = page.locator('[data-editor-slot="topbar"]');
  await expect(slot).toHaveCount(1);
  expect(await slot.evaluate((el) => el.childNodes.length)).toBe(0);
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.id = "host-action";
    button.textContent = "Ação";
    document.querySelector('[data-editor-slot="topbar"]').appendChild(button);
  });
  await expect(page.locator("#host-action")).toBeVisible();
  expect(
    await page.evaluate(() => document.body.classList.contains("md-editor")),
  ).toBe(false);
  expect(await page.evaluate(() => document.body.dataset.layout ?? null)).toBe(
    null,
  );
  expect(page.url()).toBe(`${fixtureUrl}#/host/route`);
  await expect(page.locator("base")).toHaveCount(0);
  expect(
    await page.evaluate(async () => {
      const registrations = await navigator.serviceWorker.getRegistrations();
      return registrations.length;
    }),
  ).toBe(0);
  expect(
    await page.evaluate(() => {
      try {
        window.__mount();
        return null;
      } catch (error) {
        return error.message;
      }
    }),
  ).toBe("Markdown editor already mounted");
  expect(errors).toEqual([]);
});

test("2. create, eventos, autosave e Ctrl+S", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  const created = await page.evaluate(() =>
    window.__editor.create({ name: "nota.md", text: "# A" }),
  );
  expect(created).toMatchObject({
    name: "nota.md",
    text: "# A",
    readOnly: false,
  });
  await expect(page.locator(".md-editor .cm-line").first()).toHaveText("# A");
  const openEvents = await page.evaluate(() =>
    window.__events.filter((event) => event.type === "document-open"),
  );
  expect(openEvents).toHaveLength(1);
  expect(openEvents[0].payload).toEqual({
    document: { id: created.id, name: "nota.md", readOnly: false },
  });

  await page.evaluate(() => window.__editor.open("inexistente"));
  expect(
    await page.evaluate(() => window.__editor.getDocument()),
  ).toEqual({ id: created.id, name: "nota.md", readOnly: false });

  await page.locator(".md-editor .cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("!");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__events.filter((event) => event.type === "document-change")
            .length,
      ),
    )
    .toBeGreaterThan(0);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__calls.filter((call) => call.op === "save").length,
      ),
    )
    .toBe(1);
  expect(
    await page.evaluate(() => window.__calls.find((call) => call.op === "save")),
  ).toMatchObject({ id: created.id, name: "nota.md", text: "# A!" });
  await expect(page.locator(".md-editor #status")).toHaveText("nota.md · Salvo");
  expect(
    await page.evaluate(() =>
      window.__events.some(
        (event) =>
          event.type === "save-status" &&
          event.payload.status === "saved" &&
          event.payload.name === "nota.md",
      ),
    ),
  ).toBe(true);
  expect(await page.evaluate(() => window.__editor.getText())).toBe("# A!");

  await page.keyboard.insertText("?");
  await page.keyboard.press("Control+S");
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__calls.filter((call) => call.op === "save").length,
      ),
    )
    .toBe(2);
  expect(
    await page.evaluate(() =>
      window.__calls.filter((call) => call.op === "save").at(-1),
    ),
  ).toMatchObject({ id: created.id, text: "# A!?" });
  expect(await page.evaluate(() => window.__editor.getText())).toBe("# A!?");
  const imported = await page.evaluate(async () => {
    const file = new File(["# C"], "importado.md", {
      type: "text/markdown",
    });
    return window.__editor.importFile({ file });
  });
  expect(imported).toEqual({
    document: {
      id: null,
      name: "importado.md",
      text: "# C",
      readOnly: true,
    },
    reason: null,
  });
  await expect(page.locator(".md-editor .cm-line").first()).toHaveText("# C");
  await expect(page.locator(".md-editor #status")).toHaveText(
    "importado.md · Somente leitura",
  );
  expect(
    await page.evaluate(() =>
      window.__events.some(
        (event) =>
          event.type === "save-status" &&
          event.payload.status === "readonly" &&
          event.payload.name === "importado.md",
      ),
    ),
  ).toBe(true);
  expect(page.url()).toBe(`${fixtureUrl}#/host/route`);
  expect(errors).toEqual([]);
});

test("3. destroy limpa DOM, cancela timers e permite remontar", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  await page.evaluate(() =>
    window.__editor.create({ name: "nota.md", text: "# A" }),
  );
  await page.locator(".md-editor .cm-content").click();
  await page.keyboard.insertText("x");
  await page.locator("#host-root #copy").click();
  await page.evaluate(() => window.__editor.destroy());
  expect(
    await page.evaluate(() => document.getElementById("host-root").children.length),
  ).toBe(0);
  expect(
    await page.evaluate(() =>
      document.getElementById("host-root").classList.contains("md-editor"),
    ),
  ).toBe(false);
  await page.locator("body").click();
  await page.keyboard.type("abc");
  await page.waitForTimeout(1700);
  expect(
    await page.evaluate(
      () => window.__calls.filter((call) => call.op === "save").length,
    ),
  ).toBe(0);

  await page.evaluate(() => {
    window.__events.length = 0;
    window.__editor = window.__mount();
  });
  await expect(page.locator("#host-root.md-editor .cm-content")).toBeVisible();
  await expect(page.locator("#host-root .cm-content")).toHaveCount(1);
  const created = await page.evaluate(() =>
    window.__editor.create({ name: "outra.md", text: "# B" }),
  );
  await expect(page.locator(".cm-line").first()).toHaveText("# B");
  expect(
    await page.evaluate(
      () =>
        window.__events.filter((event) => event.type === "document-open")
          .length,
    ),
  ).toBe(1);
  await page.locator(".md-editor .cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("!");
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__calls.filter((call) => call.op === "save").length,
      ),
    )
    .toBe(1);
  expect(
    await page.evaluate(() =>
      window.__calls.filter((call) => call.op === "save").at(-1),
    ),
  ).toMatchObject({ id: created.id, text: "# B!" });
  expect(page.url()).toBe(`${fixtureUrl}#/host/route`);
  expect(errors).toEqual([]);
});
