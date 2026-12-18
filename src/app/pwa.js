import { registerSW } from "virtual:pwa-register";

if (
  "serviceWorker" in navigator &&
  (location.protocol === "http:" || location.protocol === "https:")
) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) return;
    try {
      if (sessionStorage.getItem("pwa-reloaded")) return;
      sessionStorage.setItem("pwa-reloaded", "1");
    } catch {
      return;
    }
    location.reload();
  });
  registerSW({ immediate: true });
}
