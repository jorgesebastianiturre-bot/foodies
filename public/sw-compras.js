// Service Worker — Foodies Cadete PWA
// v2: la app se pide siempre a la red primero (así los cadetes reciben las correcciones al abrirla)
// y el caché queda solo como respaldo si no hay internet.
const CACHE = "compras-v1";

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "./index.html"])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
  ));
  self.clients.claim();
});

// La página avisa qué archivos usa, y se guardan todos para poder abrir la app sin internet
self.addEventListener("message", e => {
  if (e.data && e.data.tipo === "guardar" && Array.isArray(e.data.urls)) {
    e.waitUntil(caches.open(CACHE).then(c => Promise.all(e.data.urls.map(u => c.add(u).catch(() => {})))));
  }
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  if (!e.request.url.startsWith(self.location.origin)) return; // Supabase, WhatsApp, etc.: sin tocar
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) { const clone = res.clone(); caches.open(CACHE).then(c => c.put(e.request, clone)); }
      return res;
    }).catch(() => caches.match(e.request).then(c => c || caches.match("./index.html")))
  );
});
