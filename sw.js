// Network first, cache as offline fallback: no stale versions while developing.
const CACHE = 'drumtune';
const FILES = ['./', 'index.html', 'app.js', 'pitch.js', 'presets.js', 'metronome.js', 'views.js', 'kit.js', 'strings.js', 'manifest.json', 'icon.svg'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
