// Service worker GagahEdu: menyimpan aset statis situs ini sendiri
// (JS/CSS/gambar) agar membuka cepat dan tetap tampil saat jaringan
// tersendat. Panggilan API tidak pernah disentuh: di hosting, API
// berada di asal yang sama dengan halaman (funlearning.my.id/api),
// jadi pengecualiannya harus menyebut jalurnya, bukan asalnya.
// v6: precache shell saat install (offline jalan sejak kunjungan
// pertama), cache navigate hanya respons ok, request Range dilewati.
const CACHE = 'gagahedu-v6'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon-192-v4.png', '/icons/icon-512-v4.png', '/icons/maskable-512-v4.png', '/icons/apple-touch-icon-v4.png', '/icons/favicon-32-v4.png']

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return
  if (e.request.headers.has('range')) return
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok) {
            const salin = r.clone()
            caches.open(CACHE).then((c) => c.put('/index.html', salin)).catch(() => {})
          }
          return r
        })
        .catch(() => caches.match('/index.html'))
    )
    return
  }
  e.respondWith(
    caches.match(e.request).then((ada) => {
      const ambil = fetch(e.request)
        .then((r) => {
          if (r.ok) {
            const salin = r.clone()
            caches.open(CACHE).then((c) => c.put(e.request, salin)).catch(() => {})
          }
          return r
        })
        .catch(() => ada)
      return ada || ambil
    })
  )
})
