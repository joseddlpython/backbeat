// Keeps a complete copy of the app on the device, so it opens with no signal.
// build.py fills in the version and file list; each new version replaces the old copy as a whole.
const VERSION = 'backbeat-de163edbd2';
const FILES = ["./", "icons/icon-180.png", "icons/icon-512.png", "index.html", "manifest.webmanifest", "samples/kick.flac", "samples/snare-birch.flac", "samples/snare.flac", "samples/stick.flac", "src/app.js", "src/chords.js", "src/count-in.js", "src/demo.js", "src/drums.js", "src/fft.js", "src/mic-worklet.js", "src/patterns.js", "src/sounds.js", "src/tempo.js", "src/transport.js", "style.css"];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(
    caches.open(VERSION)
      .then((cache) => cache.match(event.request, { ignoreSearch: true }))
      .then((hit) => hit || fetch(event.request)),
  );
});
