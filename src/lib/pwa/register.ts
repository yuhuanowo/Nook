/** Register the service worker (production only; no-op on the server and in dev). */
export function registerServiceWorker() {
  if (typeof window === "undefined" || process.env.NODE_ENV !== "production") return;
  if (!("serviceWorker" in navigator)) return;
  const go = () => navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}
