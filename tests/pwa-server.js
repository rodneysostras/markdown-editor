import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("../dist", import.meta.url)));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
};

export async function startStaticServer({ serviceWorker = true } = {}) {
  const server = http.createServer(async (req, res) => {
    const send = (status, headers, body) => {
      res.writeHead(status, { "Cache-Control": "no-store", ...headers });
      res.end(body);
    };
    try {
      if (req.method !== "GET") {
        send(405, { "Content-Type": "text/plain; charset=utf-8" }, "Method Not Allowed");
        return;
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        send(404, { "Content-Type": "text/plain; charset=utf-8" }, "Not Found");
        return;
      }
      if (!pathname.startsWith("/app/") || pathname.includes("\0") || pathname.includes("\\")) {
        send(404, { "Content-Type": "text/plain; charset=utf-8" }, "Not Found");
        return;
      }
      let rel = pathname.slice("/app/".length);
      if (rel === "") rel = "index.html";
      if (!serviceWorker && rel === "sw.js") {
        send(
          200,
          { "Content-Type": "text/javascript; charset=utf-8" },
          "// service worker disabled for tests\n",
        );
        return;
      }
      const sendNotFound = async () => {
        try {
          const fallback = await readFile(path.join(ROOT, "404.html"));
          send(404, { "Content-Type": "text/html; charset=utf-8" }, fallback);
        } catch {
          send(404, { "Content-Type": "text/plain; charset=utf-8" }, "Not Found");
        }
      };
      if (rel.split("/").includes("..")) {
        send(404, { "Content-Type": "text/plain; charset=utf-8" }, "Not Found");
        return;
      }
      const filePath = path.resolve(ROOT, rel);
      if (!filePath.startsWith(ROOT + path.sep)) {
        send(404, { "Content-Type": "text/plain; charset=utf-8" }, "Not Found");
        return;
      }
      const type = MIME[path.extname(filePath).toLowerCase()];
      if (!type) {
        await sendNotFound();
        return;
      }
      let body;
      try {
        body = await readFile(filePath);
      } catch {
        await sendNotFound();
        return;
      }
      send(200, { "Content-Type": type, "Content-Length": String(body.length) }, body);
    } catch {
      send(500, { "Content-Type": "text/plain; charset=utf-8" }, "Internal Server Error");
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}/app/index.html`,
    close: async () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections?.();
      }),
  };
}
