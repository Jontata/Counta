const CACHE_NAME = 'counta-v01';
const APP_SHELL = [
    '/',
    '/static/css/main.css',
    '/static/css/modal.css',
    '/static/css/leaderboard.css',
    '/static/js/vendor/dexie.min.js',
    '/static/js/theme.js',
    '/static/js/api.js',
    '/static/js/db.js',
    '/static/js/sync.js',
    '/static/js/toast.js',
    '/static/js/grid.js',
    '/static/js/modal.js',
    '/static/js/removal.js',
    '/static/js/leaderboard.js',
    '/static/js/settings.js',
    '/static/js/app.js',
    '/static/assets/icons/icon-192.svg',
    '/static/assets/icons/icon-512.svg',
    '/manifest.webmanifest',
];


// Pre-cache app shell on install
// Server sends Cache-Control: no-store so browser HTTP cache won't serve stale content
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) =>
            cache.addAll(APP_SHELL)
        ).then(() => self.skipWaiting())
    );
});

// Clean old caches on activate, then claim clients
// The page's controllerchange listener (in app.js) triggers the reload
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((names) =>
                Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
            )
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // API calls: network-first, fall through if offline (handled by client-side db)
    if (url.pathname.startsWith('/api/')) {
        event.respondWith(
            fetch(event.request)
                .then((res) => {
                    // Cache GET API responses for offline reference data
                    if (event.request.method === 'GET' && res.ok) {
                        const clone = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                    }
                    return res;
                })
                .catch(() => {
                    // Return cached API response if available
                    return caches.match(event.request).then((cached) => {
                        if (cached) return cached;
                        return new Response(JSON.stringify({ error: 'offline' }), {
                            status: 503,
                            headers: { 'Content-Type': 'application/json' },
                        });
                    });
                })
        );
        return;
    }

    // Static assets + app shell: cache-first with background revalidation
    event.respondWith(
        caches.match(event.request).then((cached) => {
            if (cached) {
                // Revalidate in background
                fetch(event.request).then((res) => {
                    if (res.ok) {
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, res));
                    }
                }).catch(() => {});
                return cached;
            }
            return fetch(event.request).then((res) => {
                if (res.ok) {
                    const clone = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                }
                return res;
            });
        })
    );
});
