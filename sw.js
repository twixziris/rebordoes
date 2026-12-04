// Guarda a app para abrir mesmo sem rede. Os dados vêm sempre da base de dados quando há ligação.
const CACHE='rebordoes-v56';
const FILES=['./','index.html','app.js?v=56','fonts/montserrat.woff','fonts/barlow-condensed-semibold.woff','fonts/barlow-condensed-bold.woff','fonts/barlow-condensed-extrabold.woff','logos.json','patrocinadores/imocarisma.jpg','patrocinadores/braseiro-das-aves.jpg','patrocinadores/barbearia-bela.jpg','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return; // base de dados e fontes: sempre pela rede
  // sem cache do browser: cada abertura vai buscar a versão mais recente ao GitHub
  e.respondWith(fetch(u.href,{cache:'no-cache'}).then(r=>{const c=r.clone();caches.open(CACHE).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))));
});
// notificações: convocatória, treino alterado, lembrete no dia do jogo
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){d={body:e.data?e.data.text():''}}
  e.waitUntil(self.registration.showNotification(String(d.title||'FC Rebordões').slice(0,80),{body:String(d.body||'').slice(0,240),icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:String(d.tag||'aviso').slice(0,80),renotify:true,data:{url:d.url||''}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();let url=self.registration.scope;
  try{const u=new URL((e.notification.data&&e.notification.data.url)||'',self.registration.scope);if(u.origin===location.origin)url=u.href}catch(x){}
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(ws=>{const w=ws.find(c=>c.url.startsWith(self.registration.scope));if(w){if(w.navigate)w.navigate(url).catch(()=>{});return w.focus()}return clients.openWindow(url)}))});
