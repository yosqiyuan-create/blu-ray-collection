// ブルーレイコレクション Service Worker
// 方針：常にネットワーク優先。オフライン時だけキャッシュを使う。
// data.json と images/ は SW では保存しない（古い表示を残さないため）。
const CACHE = 'bdc-shell-v1.1.0';
const SHELL = ['./', 'index.html', 'style.css?v=1.1.0', 'app.js?v=1.1.0', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // データと画像はブラウザに任せる（アプリ側で no-store 取得）
  if (url.pathname.endsWith('/data.json') || url.pathname.includes('/images/')) return;
  e.respondWith(
    fetch(req, { cache: 'no-store' })
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('index.html')))
  );
});
