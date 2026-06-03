const CACHE_NAME = 'love-diary-v1';
const PRECACHE = [
    './',
    './index.html',
    './css/style.css',
    './js/app.js',
    './js/db.js',
    './js/utils.js',
    'https://unpkg.com/dexie@4.0.8/dist/dexie.min.js',
    'https://fonts.googleapis.com/css2?family=ZCOOL+XiaoWei&display=swap'
];

self.addEventListener('install', e => {
    e.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await cache.addAll(PRECACHE);
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', e => {
    e.waitUntil((async () => {
        const keys = await caches.keys();
        for (const key of keys) {
            if (key !== CACHE_NAME) await caches.delete(key);
        }
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', e => {
    if (e.request.method !== 'GET') return;
    e.respondWith((async () => {
        const cached = await caches.match(e.request);
        if (cached) return cached;
        try {
            const res = await fetch(e.request);
            if (res.ok) {
                const cache = await caches.open(CACHE_NAME);
                cache.put(e.request, res.clone());
            }
            return res;
        } catch {
            return new Response('Offline', { status: 503 });
        }
    })());
});
