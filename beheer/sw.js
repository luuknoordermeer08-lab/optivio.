'use strict';
const CACHE='optivio-control-v3',root=self.registration.scope,url=p=>new URL(p,root).href;
const ASSETS=['./','./index.html','./manifest.json','./control.css?v=3','./control.js?v=3','../portal-assets/config.js','icon-192.png','icon-512.png'].map(url);
const ALLOWED=new Set(ASSETS),INDEX=url('./index.html');
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(a=>new Request(a,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('optivio-control-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const u=new URL(e.request.url),r=new URL(root),nav=e.request.mode==='navigate'&&u.origin===r.origin&&[r.pathname,r.pathname+'index.html'].includes(u.pathname),key=nav?INDEX:e.request.url;
 if(!nav&&!ALLOWED.has(key))return;
 e.respondWith((async()=>{const c=await caches.open(CACHE);try{const res=await fetch(e.request,{cache:'no-store'});if(res.ok)try{await c.put(key,res.clone())}catch{};return res}catch{return (await c.match(key))||new Response('Geen internetverbinding',{status:503})}})());
});
