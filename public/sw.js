// Service worker minimal — hanya supaya ChatApp memenuhi syarat "Add to
// Home Screen" / bisa diinstal sebagai app di HP. Sengaja tidak menyimpan
// cache berat karena ini aplikasi chat real-time (data harus selalu baru).
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  event.respondWith(fetch(event.request));
});
