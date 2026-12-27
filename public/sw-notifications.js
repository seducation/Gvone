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
