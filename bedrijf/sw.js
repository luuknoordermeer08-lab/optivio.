'use strict';
const CACHE='optivio-bedrijf-v4';
const ROOT=self.registration.scope;
const url=p=>new URL(p,ROOT).href;
const ASSETS=['./','./index.html','./manifest.json?v=4','./icon-192.png','./icon-512.png','./app.js?v=4','./contractor.css?v=4','../portal-assets/ui.css','../portal-assets/common.js','../portal-assets/config.js'].map(url);
const ALLOWED=new Set(ASSETS);
const INDEX=url('./index.html');
self.addEventListener('install',event=>event.waitUntil(
  caches.open(CACHE).then(c=>c.addAll(ASSETS.map(src=>new Request(src,{cache:'reload'})))).then(()=>self.skipWaiting())
));
self.addEventListener('activate',event=>event.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('optivio-bedrijf-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const u=new URL(event.request.url), root=new URL(ROOT);
  const isAppPage=event.request.mode==='navigate'&&u.origin===root.origin&&[root.pathname,root.pathname+'index.html'].includes(u.pathname);
  const key=isAppPage?INDEX:event.request.url;
  if(!isAppPage&&!ALLOWED.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{const response=await fetch(event.request,{cache:'no-store'});
      if(response.ok){try{await cache.put(key,response.clone())}catch{}}
      if(response.status>=500){const offline=await cache.match(key);if(offline)return offline}
      return response;
    }catch{ return (await cache.match(key))||new Response('Geen internetverbinding',{status:503}); }
  })());
});
