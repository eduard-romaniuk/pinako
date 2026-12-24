/*
 * Receives what other apps share to Pinako (share_target in manifest.json).
 * The sign-in lives in the page, so the server can't take the share: it is
 * put aside here, and the page at /share picks it up (src/features/share-in).
 *
 * Nothing else goes through this worker. It must not cache the app: every
 * release has to show at once.
 */
const SHARES = 'pinako.shares';
/** A share nobody saved goes after this long. */
const MAX_AGE = 24 * 60 * 60 * 1000;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'POST' && new URL(request.url).pathname === '/share') event.respondWith(receive(request));
});

async function receive(request) {
  try {
    const form = await request.formData();
    const shares = await caches.open(SHARES);
    for (const old of await shares.keys()) {
      if (Date.now() - Number(new URL(old.url).searchParams.get('id')) > MAX_AGE) await shares.delete(old);
    }
    const address = `/share?id=${Date.now()}`;
    await shares.put(address, new Response(form));
    // 303: the page is opened with GET, so reloading it doesn't share again
    return Response.redirect(address, 303);
  } catch {
    return Response.redirect('/share?missed', 303);
  }
}
