import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { viteSingleFile } from "vite-plugin-singlefile";
import { includeHtml } from "./build/include-html.js";

export default defineConfig({
  base: "./",
  plugins: [
    includeHtml(),
    viteSingleFile(),
    VitePWA({
      strategies: "generateSW",
      registerType: "autoUpdate",
      injectRegister: null,
      includeManifestIcons: false,
      manifest: {
        id: "./",
        name: "Markdown Editor",
        short_name: "Markdown",
        description:
          "Editor markdown leve com preview ao vivo para GitHub Issues",
        lang: "pt-BR",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#fffdf7",
        theme_color: "#1e1e1e",
        icons: [
          {
            src: "icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        inlineWorkboxRuntime: true,
        navigateFallback: "index.html",
        globPatterns: ["**/*.{html,js,css,png,svg,webmanifest}"],
        // singlefile sets assetsDir to ""; avoid its /^/ default marking every precache entry revision-less.
        dontCacheBustURLsMatching: /^$/,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/.*/i,
            handler: "CacheFirst",
            options: { cacheName: "mermaid-cdn" },
          },
        ],
      },
    }),
  ],
});
