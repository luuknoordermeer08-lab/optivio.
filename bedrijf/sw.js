'use strict';
const CACHE='optivio-bedrijf-v2';
const ASSETS=['./','./index.html','./manifest.json','./icon-192.png','./icon-512.png','./app.js','./contractor.css','../portal-assets/ui.css','../portal-assets/common.js','../portal-assets/config.js'];
const ALLOWED=new Set(ASSETS.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('optivio-bedrijf-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!ALLOWED.has(event.request.url))return;
  event.respondWith(fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(event.request,copy)));}return response;}).catch(()=>caches.match(event.request).then(r=>r||new Response('Geen internetverbinding',{status:503}))));
});
