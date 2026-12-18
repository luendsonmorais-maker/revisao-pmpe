const CACHE = "revisao-pmpe-__VERSAO__";
const BASE = ["icons/icons.svg", "icons/recife.svg", "icons/font.woff2", "./", "index.html", "data.json", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("revisao-pmpe-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const mesmo = url.origin === location.origin;
  if (url.hostname.endsWith(".supabase.co")) return; // banco: sempre direto na rede
  const vivo = mesmo && (req.mode === "navigate" || url.pathname.endsWith("/data.json") || url.pathname.endsWith("/index.html"));
  if (vivo) {
    // rede primeiro, para receber os cartões novos; sem internet, usa a cópia salva
    e.respondWith(fetch(req, { cache: "no-cache" }).then(r => {
      if (!r.ok) throw new Error("Sem atualização");
      const copia = r.clone();
      caches.open(CACHE).then(c => c.put(req.mode === "navigate" ? "index.html" : req, copia));
      return r;
    }).catch(() => caches.match(req.mode === "navigate" ? "index.html" : req, { ignoreSearch: true })));
    return;
  }
  // fontes e ícones: cópia salva primeiro
  e.respondWith(caches.match(req).then(m => m || fetch(req).then(r => {
    if (r.ok || r.type === "opaque") { const copia = r.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
    return r;
  })));
});
