// The page opens again without a network: every file it has fetched is kept, and the network is tried first.
// Every page under one github.io address shares the same storage, so the name must be this page's own.
const PAGE = "vn-sales-file-checker-", STORE = `${PAGE}1`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith(PAGE) && n !== STORE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));

async function fresh(request) {
  const store = await caches.open(STORE);
  try {
    const response = await fetch(request);
    if (response.status === 200) await store.put(request, response.clone());
    return response;
  } catch (error) {
    const kept = await store.match(request, { ignoreSearch: request.mode === "navigate" });
    if (kept) return kept;
    throw error;
  }
}

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method === "GET" && new URL(request.url).origin === self.location.origin) e.respondWith(fresh(request));
});
