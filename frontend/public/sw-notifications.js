/* AgriPulse AI Service Worker for Optional Web Push Notifications (Phase 6) */

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = { title: 'AgriPulse AI Marketplace', body: 'New marketplace update', url: '#notifications' };
  try {
    const parsed = event.data.json();
    payload = {
      title: parsed.title || payload.title,
      body: parsed.body || payload.body,
      url: parsed.action_url || payload.url,
    };
  } catch {
    payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      data: { url: payload.url },
      tag: 'agripulse-marketplace-alert',
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '#notifications';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.navigate('/' + targetUrl);
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/' + targetUrl);
      }
    })
  );
});
