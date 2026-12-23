self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          if (!/\.(js|css)$/.test(new URL(request.url).pathname)) continue;
          const response = await cache.match(request);
          if (/text\/html/.test(response?.headers.get('content-type') ?? '')) await cache.delete(request);
        }
      }
    })(),
  );
});
