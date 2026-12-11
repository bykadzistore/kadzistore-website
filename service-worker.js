/* KADZI STORE Web Push service worker */
self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch (_) { payload = { body: event.data ? event.data.text() : "" }; }
  const title = String(payload.title || "KADZI STORE").slice(0, 120);
  const body = String(payload.body || "Новое уведомление").slice(0, 240);
  const target = String(payload.url || "/");
  const safeUrl = target.startsWith("/") && !target.startsWith("//") ? target : "/";
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    tag: payload.tag ? String(payload.tag).slice(0, 100) : undefined,
    renotify: false,
    data: { url: safeUrl }
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        if ("navigate" in client) await client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});
