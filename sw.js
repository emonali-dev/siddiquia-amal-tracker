const CACHE="siddiquia-amal-v3";
const ASSETS=["./","./index.html","./manifest.json","./cloud.js","./supabase.js"];
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(u=>new Request(u,{cache:"reload"})))))});
// Only this app's own caches: other apps can share the same github.io origin.
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith("siddiquia-amal-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// Network first so updates reach the phone; the cache is for offline use.
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET"||!e.request.url.startsWith(self.registration.scope))return;
  e.respondWith(fetch(e.request,{cache:"no-cache"}).then(r=>{if(r.ok){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(e.request,copy)))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||Response.error())));
});
