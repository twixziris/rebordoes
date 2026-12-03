// Guarda a app para abrir mesmo sem rede. Os dados vêm sempre da base de dados quando há ligação.
const CACHE='rebordoes-v39';
const FILES=['./','index.html','app.js?v=39','fonts/montserrat.woff','fonts/barlow-condensed-semibold.woff','fonts/barlow-condensed-bold.woff','fonts/barlow-condensed-extrabold.woff','logos.json','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return; // base de dados e fontes: sempre pela rede
  // sem cache do browser: cada abertura vai buscar a versão mais recente ao GitHub
  e.respondWith(fetch(u.href,{cache:'no-cache'}).then(r=>{const c=r.clone();caches.open(CACHE).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))));
});
