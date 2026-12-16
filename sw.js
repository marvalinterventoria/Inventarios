/**
 * SERVICE WORKER - MODO OFFLINE PARA PWA DE INVENTARIOS
 * - Almacena en caché la interfaz completa (HTML, CSS, JS, íconos, fuentes).
 * - Estrategia Network-First con bypass de caché HTTP (no-cache) para recibir
 *   actualizaciones al instante en celular/escritorio, con caída inmediata a caché sin conexión.
 * - Nunca cachea archivos multimedia ni fotos en el dispositivo.
 */
const CACHE_NAME = 'inventarios-pwa-v9';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css?v=9',
  './js/config.js?v=9',
  './js/txtParser.js?v=9',
  './js/mathCalc.js?v=9',
  './js/api.js?v=9',
  './js/app.js?v=9',
  './icons/app-icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (k) { return k !== CACHE_NAME; })
          .map(function (k) { return caches.delete(k); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;

  // No interceptar peticiones POST ni llamadas a la API de Google Apps Script
  if (req.method !== 'GET' || req.url.indexOf('script.google.com') >= 0 || req.url.indexOf('googleusercontent.com') >= 0) {
    return;
  }

  const isSameOrigin = req.url.startsWith(self.location.origin);
  const fetchPromise = isSameOrigin
    ? fetch(req, { cache: 'no-cache' })
    : fetch(req);

  event.respondWith(
    fetchPromise
      .then(function (networkRes) {
        if (networkRes && networkRes.status === 200 && (isSameOrigin || req.url.indexOf('fonts.googleapis.com') >= 0 || req.url.indexOf('fonts.gstatic.com') >= 0)) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          });
        }
        return networkRes;
      })
      .catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (cached) {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html', { ignoreSearch: true });
          }
          return new Response('Sin conexión', { status: 503 });
        });
      })
  );
});
