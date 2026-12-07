// Minimal service worker: just enough to receive Web Push notifications
// and focus/open the app when one's tapped. No offline caching — this
// app isn't trying to be a full PWA, just needs a push receiver.

self.addEventListener("push", (event) => {
  let data = { title: "Open Jam", body: "You're up!" };
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "Open Jam", {
      body: data.body || "",
      icon: "/favicon.ico",
      tag: "openjam-next-up",
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientsArr) => {
      const existing = clientsArr.find((c) => c.url.includes("/musician/"));
      if (existing) return existing.focus();
      if (self.clients.openWindow) return self.clients.openWindow("/");
    })
  );
});
