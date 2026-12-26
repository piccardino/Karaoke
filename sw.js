// Retire the older cache-first client, including its public key and stale UI.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      await caches.delete('karaoke-cache-v1')
      await self.registration.unregister()
    })(),
  ),
)
