// tsconfig の lib は DOM 前提（アプリ本体の型チェックのため）。
// `/// <reference lib="webworker" />` を足すと lib.webworker.d.ts が
// プログラム全体にマージされ、DOM 側の `self` / `location` / `navigator` 等の
// 型と衝突し、TS2403（重複する変数宣言）や TS2717（プロパティの型不一致）が
// 大量に出る（1つの tsconfig は1つの lib 集合しか持てないため）。
// そのため webworker の型は取り込まず、この Service Worker が実際に使う
// API 形状だけを最小限に自前定義する。`caches` / `location` / `fetch` /
// `Request` / `Response` は DOM lib に既にあるためそのまま使える。

interface SwLifecycleEvent {
  waitUntil(p: Promise<unknown>): void;
}
interface SwFetchEvent {
  request: Request;
  respondWith(p: Promise<Response>): void;
}
interface SwGlobalScope {
  addEventListener(type: 'install' | 'activate', listener: (e: SwLifecycleEvent) => void): void;
  addEventListener(type: 'fetch', listener: (e: SwFetchEvent) => void): void;
  skipWaiting(): void;
  clients: { claim(): void };
}

const sw = self as unknown as SwGlobalScope;

const CACHE = 'baseline-shell-v1';

sw.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest'])),
  );
  sw.skipWaiting();
});

sw.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  sw.clients.claim();
});

/**
 * 同一オリジンの GET だけを扱う。
 * まずネットワークを試し、失敗したらキャッシュを返す（オフラインでも起動できる）。
 * キャッシュにも無い場合、ナビゲーション（画面遷移）リクエストに限り
 * index.html を返す。画像や JS 等の取得失敗まで HTML を返すと
 * Content-Type が食い違い、原因調査がしづらくなるため。
 */
sw.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        // キャッシュへの書き込みは respondWith にも waitUntil にも紐付いて
        // いない投げっぱなしの Promise。容量超過などで reject すると毎回
        // unhandled rejection になるため、ここで握りつぶす。
        // 書き込みに失敗してもレスポンス自体は返せるので、アプリは止めない。
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => {
          if (hit) return hit;
          if (req.mode === 'navigate') return caches.match('./index.html') as Promise<Response>;
          return Promise.reject(new Error('offline and not cached'));
        }),
      ),
  );
});
