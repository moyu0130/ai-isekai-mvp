/**
 * 《AI 异世界》PWA Service Worker（Network-First 策略：联网始终拉取新版，断网自动回退本地缓存）
 */
'use strict';

const CACHE_NAME = 'ai-isekai-shell-v1.4.1-hotfix';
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
  './core/assets.js',
  './core/audio.js',
  './game.js',
  './sandbox-map.js',
  './sandbox-engine.js',
  './tutorial.js',
  './sandbox-ui.js',
  './demo-shell.js',
  './assets/maps/board-day.webp',
  './assets/maps/board-night.webp',
  './assets/portraits/swordsman.webp',
  './assets/portraits/shieldbearer.webp',
  './assets/portraits/mage_apprentice.webp',
  './assets/portraits/knight.webp',
  './assets/portraits/flagbearer.webp',
  './assets/portraits/goblin.webp',
  './assets/portraits/goblin_shaman.webp',
  './assets/portraits/wolf.webp',
  './assets/portraits/jungle_boar.webp',
  './assets/portraits/ogre.webp',
  './assets/portraits/holy_talisman.webp',
  './assets/portraits/invisibility_spell.webp'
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
