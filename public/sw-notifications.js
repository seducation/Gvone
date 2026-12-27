self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      try {
        payload = { title: 'Gvone Chat', body: event.data.text() };
      } catch {
        payload = { title: 'Gvone Chat', body: 'New message' };
      }
    }
  }

  const title = payload.title || 'Gvone Chat';
  const conversationId = payload.conversationId || '';
  const messageId = payload.messageId || '';
  const tag = payload.tag || (conversationId ? `gvone_conv_${conversationId}` : 'gvone_push');

  const options = {
    body: payload.body || 'New message',
    icon: payload.icon || './pwa-192x192.png',
    badge: './pwa-192x192.png',
    tag,
    renotify: true,
    silent: false,
    vibrate: [150, 75, 150],
    timestamp: payload.timestamp || Date.now(),
    data: {
      conversationId,
      messageId,
    },
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If a visible tab is already actively showing this exact chat, skip waking with a duplicate OS banner
      const activelyViewingThisChat = clientList.some(
        (c) =>
          c.visibilityState === 'visible' &&
          c.focused &&
          !payload.force
      );
      if (activelyViewingThisChat && payload.skipWhenFocused) {
        return undefined;
      }
      return self.registration.showNotification(title, options);
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const conversationId = data.conversationId || '';
  const messageId = data.messageId || '';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'GVONE_OPEN_CONVERSATION',
            conversationId,
            messageId,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        const params = new URLSearchParams();
        if (conversationId) params.set('chat', conversationId);
        if (messageId) params.set('msg', messageId);
        const query = params.toString();
        return self.clients.openWindow(query ? `./?${query}` : './');
      }
      return undefined;
    })
  );
});
