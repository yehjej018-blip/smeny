/**
 * Service Worker: график открывается и работает без интернета.
 * Стратегия: при установке кладём оболочку приложения в кэш,
 * дальше отдаём из кэша и тихо обновляем его в фоне (stale-while-revalidate).
 * При изменении файлов достаточно поднять версию CACHE.
 */
const CACHE = 'smeny-v20';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/icons.js',
  './js/store.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' — мимо HTTP-кэша GitHub Pages (max-age=600), иначе в новый кэш попадали старые файлы
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Удаляем кэши старых версий
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  // Сначала сеть (свежая версия сразу), без интернета или если сеть думает дольше 3 с, из кэша
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const fromCache = () => cache.match(request, { ignoreSearch: true }).then((r) => r || cache.match('./index.html'));
      const network = fetch(request, { cache: 'no-cache' }).then((response) => {
        if (response.ok) cache.put(request, response.clone());
        return response;
      });
      const timeout = new Promise((res) => setTimeout(res, 3000)).then(async () => (await cache.match(request, { ignoreSearch: true })) || network);
      try { return await Promise.race([network, timeout]); } catch (e) { return fromCache(); }
    })
  );
});
