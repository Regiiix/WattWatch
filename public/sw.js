const STATIC_CACHE = "wattwatch-static-v1";
const STATIC_ASSET_PREFIXES = ["/icons/"];
const STATIC_EXACT_PATHS = ["/icon.svg", "/favicon.ico", "/manifest.webmanifest"];
const HASHED_NEXT_ASSET_RE = /^\/_next\/static\/(?:chunks|css|media)\/.*[.-][0-9a-f]{8,}\./i;

function isStaticAssetPath(pathname) {
  return (
    HASHED_NEXT_ASSET_RE.test(pathname) ||
    STATIC_EXACT_PATHS.includes(pathname) ||
    STATIC_ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

function sanitizeSameOriginPath(rawUrl) {
  if (typeof rawUrl !== "string") return "/";
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/";
  }
  return trimmed;
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("wattwatch-static-") && key !== STATIC_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Cache-first for immutable hashed Next.js assets & static brand icons
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok && response.type === "basic") {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      })
    );
    return;
  }

  // Network-first for HTML navigations so signed-in sessions & deployments stay fresh
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic" && !url.search) {
            const copy = response.clone();
            caches
              .open(STATIC_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return (await caches.match("/")) || Response.error();
        })
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "WattWatch Manual Lock Complete",
    body: "Your timed appliance test has completed. Open WattWatch to inspect kWh and cost totals.",
    url: "/",
    sessionId: "manual-lock-complete"
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: parsed.title || payload.title,
          body: parsed.body || payload.body,
          url: sanitizeSameOriginPath(parsed.url),
          sessionId: parsed.sessionId || payload.sessionId
        };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/wattwatch-plug-192.png",
      badge: "/icons/wattwatch-badge-96.png",
      tag: `wattwatch-lock-${payload.sessionId}`,
      requireInteraction: false,
      vibrate: [140, 60, 140],
      actions: [
        { action: "view", title: "View Details" },
        { action: "dismiss", title: "Dismiss" }
      ],
      data: { url: sanitizeSameOriginPath(payload.url), sessionId: payload.sessionId }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action === "dismiss") {
    return;
  }
  const targetUrl = sanitizeSameOriginPath(
    event.notification.data && event.notification.data.url
  );

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
