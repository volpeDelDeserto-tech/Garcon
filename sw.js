// Non memorizzare MAI richieste Supabase: cache soltanto file pubblici dell'app.
const CACHE = 'garcon-shell-0.9.0';
const FILES = ['./','./index.html','./styles.css','./config.js','./api.js','./store.js','./domain.js','./app.js','./export.js','./stats.js','./charts.js','./updates.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./assets/rustic-wall.webp','./assets/fonts/playfair-regular.ttf','./assets/fonts/playfair-italic.ttf','./assets/fonts/playfair-bold.ttf','./assets/ui/book.png','./assets/ui/chart.png','./assets/ui/fork.png','./assets/ui/gear.png','./assets/ui/notes.png','./assets/ui/utensils.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('garcon-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const u=new URL(event.request.url);
  if(event.request.method!=='GET'||u.origin!==self.location.origin)return;
  // La guida è online e non deve mai ricevere il fallback privato della PWA.
  if(u.pathname.startsWith(new URL('guida/',self.registration.scope).pathname))return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).catch(()=>caches.match('./index.html')));
    return;
  }
  if(!FILES.some(f=>new URL(f,self.registration.scope).href===u.href))return;
  event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));
});
