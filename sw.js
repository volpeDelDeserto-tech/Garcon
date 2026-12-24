// Non memorizzare MAI richieste Supabase: cache soltanto file pubblici dell'app.
const CACHE = 'garcon-shell-0.6.0';
const FILES = ['./','./index.html','./styles.css','./config.js','./api.js','./store.js','./domain.js','./app.js','./export.js','./stats.js','./updates.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('garcon-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const u=new URL(event.request.url);
  if(event.request.method!=='GET'||u.origin!==self.location.origin)return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).catch(()=>caches.match('./index.html')));
    return;
  }
  if(!FILES.some(f=>new URL(f,self.registration.scope).href===u.href))return;
  event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));
});
