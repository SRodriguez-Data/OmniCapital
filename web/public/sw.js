// Service worker de OmniCapital: muestra los avisos del asesor que envía el agente diario (Web Push) y, al tocarlos,
// abre la app en la pantalla que corresponde.
const CACHE = 'omni-static-v1';
const icons = ['/icon-192.png','/icon-512.png'];
self.addEventListener('install', e=>e.waitUntil((async()=>{
  await (await caches.open(CACHE)).addAll(icons);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e=>e.waitUntil((async()=>{
  for(const k of await caches.keys()) if(k.startsWith('omni-static-') && k!==CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||url.origin!==location.origin||url.search||e.request.headers.has('authorization'))return;
  if(!icons.includes(url.pathname)&&!/^\/_next\/static\/.*\.(js|css|woff2)$/.test(url.pathname))return;
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const hit=await cache.match(e.request);
    if(hit)return hit;
    const response=await fetch(e.request);
    if(response.ok && !response.redirected && /immutable/i.test(response.headers.get('cache-control')||'')){
      try{
        await cache.put(e.request,response.clone());
        const keys=await cache.keys();
        if(keys.length>160)await cache.delete(keys[2]);
      }catch{/* sin espacio */}
    }
    return response;
  })());
});

self.addEventListener('push', evento => {
  let datos = {};
  try { datos = evento.data ? evento.data.json() : {}; } catch { datos = { cuerpo: evento.data ? evento.data.text() : '' }; }
  const titulo = datos.titulo || 'Tu asesor';
  evento.waitUntil(self.registration.showNotification(titulo, {
    body: datos.cuerpo || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: datos.etiqueta || 'asesor',
    renotify: true,
    data: { url: datos.url || '/?vista=asesor' },
  }));
});

self.addEventListener('notificationclick', evento => {
  evento.notification.close();
  const url = new URL(evento.notification.data?.url || '/?vista=asesor', self.location.origin).href;
  evento.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const v of ventanas) {
      if (new URL(v.url).origin === self.location.origin && 'focus' in v) {
        await v.navigate(url).catch(() => {});
        return v.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
