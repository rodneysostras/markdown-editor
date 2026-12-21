import net from "node:net";
import { expect, test } from "@playwright/test";
import { createServer } from "vite";
import { disableFsa, dropFile } from "./helpers.js";

let vite;
let fixtureUrl;
let localFixtureUrl;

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
  localFixtureUrl = `http://localhost:${port}/tests/fixtures/embed-local.html`;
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
  expect(
    await page.evaluate(() =>
      window.__events
        .filter((event) => event.type === "document-change")
        .at(-1),
    ),
  ).toEqual({ type: "document-change", payload: { text: "# A!" } });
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

test("4. mount local oculta compartilhar e drop sem FSA não altera URL", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(`${localFixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  await expect(page.locator("#share")).toBeHidden();
  await disableFsa(page);
  await dropFile(page, "nota.md", "# RO");
  await expect(page.locator(".md-editor #status")).toHaveText(
    "nota.md · Somente leitura",
  );
  await expect(page.locator(".md-editor .cm-line").first()).toHaveText("# RO");
  expect(page.url()).toBe(`${localFixtureUrl}#/host/route`);
  expect(await page.evaluate(() => location.hash)).toBe("#/host/route");
  expect(errors).toEqual([]);
});

test("5. controller.open com persistência customizada não altera URL", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  const first = await page.evaluate(() =>
    window.__editor.create({ name: "a.md", text: "# A" }),
  );
  await page.evaluate(() =>
    window.__editor.create({ name: "b.md", text: "# B" }),
  );
  expect(
    await page.evaluate((id) => window.__editor.open(id), first.id),
  ).toBe(true);
  await expect(page.locator(".md-editor .cm-line").first()).toHaveText("# A");
  expect(page.url()).toBe(`${fixtureUrl}#/host/route`);
  expect(await page.evaluate(() => location.hash)).toBe("#/host/route");
  expect(errors).toEqual([]);
});

test("6. rejeição em save mostra falha, mantém texto e emite save-status failed", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  await page.evaluate(() => {
    window.__hooks.save = () => Promise.reject(new Error("boom"));
  });
  await page.evaluate(() =>
    window.__editor.create({ name: "nota.md", text: "# A" }),
  );
  await page.locator(".md-editor .cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("!");
  await expect(page.locator(".md-editor #status")).toHaveText(
    "nota.md · Falha ao salvar",
  );
  expect(await page.evaluate(() => window.__editor.getText())).toBe("# A!");
  expect(
    await page.evaluate(() =>
      window.__events.some(
        (event) =>
          event.type === "save-status" &&
          event.payload.status === "failed" &&
          event.payload.name === "nota.md",
      ),
    ),
  ).toBe(true);
  expect(await page.evaluate(() => window.__editor.flush())).toBe(false);
  await expect(page.locator(".md-editor .cm-line").first()).toHaveText("# A!");
  expect(errors).toEqual([]);
});

test("7. rejeição em importLocalFile propaga no controller e vira aviso no drop", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  await page.evaluate(() => {
    window.__hooks.importLocalFile = () =>
      Promise.reject(new Error("import boom"));
  });
  const outcome = await page.evaluate(async () => {
    const file = new File(["# X"], "x.md", { type: "text/markdown" });
    try {
      await window.__editor.importFile({ file });
      return "resolved";
    } catch (error) {
      return error.message;
    }
  });
  expect(outcome).toBe("import boom");
  await disableFsa(page);
  await dropFile(page, "drop.md", "# Drop");
  await expect(page.locator(".md-editor #status")).toHaveText(
    "Não foi possível abrir o arquivo",
  );
  expect(await page.evaluate(() => window.__editor.getText())).toBe("");
  expect(page.url()).toBe(`${fixtureUrl}#/host/route`);
  expect(errors).toEqual([]);
});

test("8. save e flush após destroy são inertes", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  await page.evaluate(() =>
    window.__editor.create({ name: "nota.md", text: "# A" }),
  );
  await page.evaluate(() => window.__editor.destroy());
  const result = await page.evaluate(async () => {
    const hostStatus = document.createElement("div");
    hostStatus.id = "status";
    hostStatus.textContent = "host";
    document.body.appendChild(hostStatus);
    let downloads = 0;
    const originalCreate = URL.createObjectURL;
    const originalClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (...args) => {
      downloads++;
      return originalCreate.apply(URL, args);
    };
    HTMLAnchorElement.prototype.click = () => {
      downloads++;
    };
    const before = document.body.innerHTML;
    let error = null;
    let saveResult = "pending";
    let flushResult = "pending";
    try {
      saveResult = (await window.__editor.save()) ?? "resolved";
      flushResult = await window.__editor.flush();
    } catch (caught) {
      error = caught.message;
    }
    const after = document.body.innerHTML;
    URL.createObjectURL = originalCreate;
    HTMLAnchorElement.prototype.click = originalClick;
    return {
      downloads,
      error,
      untouched: before === after,
      hostStatus: hostStatus.textContent,
      saveResult,
      flushResult,
    };
  });
  expect(result).toEqual({
    downloads: 0,
    error: null,
    untouched: true,
    hostStatus: "host",
    saveResult: "resolved",
    flushResult: false,
  });
  expect(errors).toEqual([]);
});

test("9. save atrasado após destroy/remount não altera nova montagem", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  await page.evaluate(() => {
    window.__pendingSave = new Promise((resolve) => {
      window.__resolveSave = resolve;
    });
    window.__hooks.save = () => window.__pendingSave;
  });
  await page.evaluate(() =>
    window.__editor.create({ name: "antigo.md", text: "# A" }),
  );
  await page.locator(".md-editor .cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("!");
  await expect
    .poll(() =>
      page.evaluate(() => window.__calls.some((call) => call.op === "save")),
    )
    .toBe(true);
  await page.evaluate(() => {
    window.__oldSave = window.__editor.save();
  });
  await page.evaluate(() => {
    window.__editor.destroy();
    window.__editor = window.__mount();
  });
  await expect(page.locator("#host-root.md-editor .cm-content")).toBeVisible();
  await page.evaluate(() =>
    window.__editor.create({ name: "novo.md", text: "# N" }),
  );
  await expect(page.locator(".md-editor .cm-line").first()).toHaveText("# N");
  await expect(page.locator(".md-editor #status")).toHaveText(
    "novo.md · Salvo",
  );
  await page.evaluate(() => window.__resolveSave());
  await page.evaluate(() => window.__oldSave);
  await page.waitForTimeout(50);
  await expect(page.locator(".md-editor .cm-line").first()).toHaveText("# N");
  await expect(page.locator(".md-editor #status")).toHaveText(
    "novo.md · Salvo",
  );
  expect(await page.evaluate(() => window.__editor.getText())).toBe("# N");
  expect(await page.evaluate(() => window.__editor.flush())).toBe(true);
  expect(errors).toEqual([]);
});

test("10. importLocalFile atrasado após destroy/remount não altera nova montagem", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  await page.evaluate(() => {
    window.__pendingImport = new Promise((resolve) => {
      window.__resolveImport = resolve;
    });
    window.__hooks.importLocalFile = () => window.__pendingImport;
  });
  await disableFsa(page);
  await dropFile(page, "atrasado.md", "# Atrasado");
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__calls.some((call) => call.op === "importLocalFile"),
      ),
    )
    .toBe(true);
  await page.evaluate(() => {
    window.__editor.destroy();
    window.__editor = window.__mount();
  });
  await expect(page.locator("#host-root.md-editor .cm-content")).toBeVisible();
  await page.evaluate(() =>
    window.__editor.create({ name: "novo.md", text: "# N" }),
  );
  await expect(page.locator(".md-editor .cm-line").first()).toHaveText("# N");
  await page.evaluate(() => window.__resolveImport());
  await page.waitForTimeout(50);
  await expect(page.locator(".md-editor .cm-line").first()).toHaveText("# N");
  await expect(page.locator(".md-editor #status")).toHaveText(
    "novo.md · Salvo",
  );
  expect(await page.evaluate(() => window.__editor.getText())).toBe("# N");
  expect(errors).toEqual([]);
});

test("11. destroy com diálogo de não salvo aberto resolve pendência e permite remontar", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(`${fixtureUrl}#/host/route`);
  await expect(page.locator(".md-editor .cm-content")).toBeVisible();
  await page.evaluate(async () => {
    const file = new File(["# RO"], "ro.md", { type: "text/markdown" });
    await window.__editor.importFile({ file });
  });
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText(" x");
  await disableFsa(page);
  await dropFile(page, "outro.md", "# Outro");
  await expect(page.locator("#unsaved-dialog")).toBeVisible();
  await page.evaluate(() => {
    window.__editor.destroy();
    window.__editor = window.__mount();
  });
  await page.waitForTimeout(50);
  await expect(page.locator("#host-root.md-editor .cm-content")).toBeVisible();
  await expect(page.locator("#unsaved-dialog")).toHaveCount(1);
  expect(await page.evaluate(() => window.__editor.getText())).toBe("");
  expect(errors).toEqual([]);
});
