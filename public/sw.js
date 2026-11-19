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
  event.waitUntil(self.clients.claim());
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
