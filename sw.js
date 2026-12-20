/**
 * 《AI 异世界》PWA Service Worker（Network-First 策略：联网始终拉取新版，断网自动回退本地缓存）
 */
'use strict';

const CACHE_NAME = 'ai-isekai-shell-v1.2.0-m2';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './styles.css',
  './sandbox.css',
  './demo-shell.css',
  './core/templates.js',
  './core/storage.js',
  './core/campaign.js',
  './game.js',
  './sandbox-map.js',
  './sandbox-engine.js',
  './tutorial.js',
  './sandbox-ui.js',
  './demo-shell.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
  );
});
