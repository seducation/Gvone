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

  const kind = payload.kind || 'message';
  const title = payload.title || 'Gvone Chat';
  const conversationId = payload.conversationId || '';
  const messageId = payload.messageId || '';
  const callId = payload.callId || '';
  const callType = payload.callType || '';
  const callerId = payload.callerId || '';
  const callerName = payload.callerName || '';
  const isGroup = Boolean(payload.isGroup);
  const imageUrl = typeof payload.image === 'string' && /^https?:\/\//i.test(payload.image) ? payload.image : undefined;
  const tag =
    payload.tag ||
    (callId
      ? `gvone_call_${callId}`
      : conversationId
        ? `gvone_conv_${conversationId}`
        : 'gvone_push');

  // If the call already ended or was answered elsewhere, close the ringing notification cleanly
  if (kind === 'call_ended') {
    event.waitUntil(
      self.registration.getNotifications({ tag }).then((list) => {
        for (const n of list) {
          n.close();
        }
      })
    );
    return;
  }

  if (kind === 'call') {
    const callOptions = {
      body: payload.body || (callType === 'video' ? 'Incoming video call' : 'Incoming voice call'),
      dir: 'auto',
      icon: payload.icon || './pwa-192x192.png',
      badge: './ic_stat_gvone.png',
      tag,
      renotify: true,
      requireInteraction: true,
      silent: false,
      vibrate: [400, 200, 400, 200, 400, 800, 400, 200, 400],
      timestamp: payload.timestamp || Date.now(),
      actions: [
        { action: 'answer', title: callType === 'video' ? 'Answer Video' : 'Answer' },
        { action: 'decline', title: 'Decline' },
      ],
      data: {
        kind: 'call',
        callId,
        callType,
        callerId,
        callerName,
        isGroup,
        conversationId,
        messageId,
      },
    };
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          try {
            client.postMessage({
              type: 'GVONE_CALL_PUSH_RECEIVED',
              callId,
              callType,
              callerId,
              callerName,
              conversationId,
            });
          } catch {
            // Ignore
          }
        }
        return self.registration.showNotification(title, callOptions);
      })
    );
    return;
  }

  if (kind === 'missed_call') {
    const missedOptions = {
      body: payload.body || 'Missed call',
      dir: 'auto',
      icon: payload.icon || './pwa-192x192.png',
      badge: './ic_stat_gvone.png',
      tag,
      renotify: true,
      silent: false,
      vibrate: [180, 90, 180],
      timestamp: payload.timestamp || Date.now(),
      actions: [{ action: 'callback', title: 'Call back' }],
      data: {
        kind: 'missed_call',
        callId,
        callType,
        callerId,
        callerName,
        isGroup,
        conversationId,
        messageId,
      },
    };
    event.waitUntil(self.registration.showNotification(title, missedOptions));
    return;
  }

  const options = {
    body: payload.body || 'New message',
    dir: 'auto',
    icon: payload.icon || './pwa-192x192.png',
    badge: './ic_stat_gvone.png',
    ...(imageUrl ? { image: imageUrl } : {}),
    tag,
    renotify: true,
    requireInteraction: false,
    silent: Boolean(payload.quiet),
    vibrate: payload.quiet ? undefined : [150, 75, 150],
    timestamp: payload.timestamp || Date.now(),
    actions: conversationId
      ? [
          {
            action: 'reply',
            title: 'Reply',
            type: 'text',
            placeholder: 'Write a reply...',
          },
          {
            action: 'mark_read',
            title: 'Mark read',
          },
        ]
      : [],
    data: {
      kind: 'message',
      conversationId,
      messageId,
    },
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const activelyViewingThisChat = clientList.some(
        (c) => c.visibilityState === 'visible' && c.focused && !payload.force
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
  const kind = data.kind || 'message';
  const conversationId = data.conversationId || '';
  const messageId = data.messageId || '';
  const callId = data.callId || '';
  const callType = data.callType || 'audio';
  const action = event.action || '';
  const replyText = typeof event.reply === 'string' ? event.reply.trim() : '';

  if (kind === 'message' && action === 'mark_read' && conversationId) {
    event.waitUntil(
      Promise.all([
        self.registration
          .getNotifications()
          .then((list) => {
            for (const n of list) {
              const nd = n.data || {};
              if (n.tag === `gvone_conv_${conversationId}` || (nd.conversationId === conversationId && nd.kind === 'message')) {
                n.close();
              }
            }
          })
          .catch(() => {}),
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
          for (const client of clientList) {
            try {
              client.postMessage({
                type: 'GVONE_MARK_READ',
                conversationId,
                messageId,
              });
            } catch {
              // Ignore
            }
          }
          return undefined;
        }),
      ])
    );
    return;
  }

  if (kind === 'message' && action === 'reply' && replyText && conversationId) {
    event.waitUntil(
      Promise.all([
        self.registration
          .getNotifications()
          .then((list) => {
            for (const n of list) {
              const nd = n.data || {};
              if (n.tag === `gvone_conv_${conversationId}` || (nd.conversationId === conversationId && nd.kind === 'message')) {
                n.close();
              }
            }
          })
          .catch(() => {}),
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
          if (clientList.length > 0) {
            for (const client of clientList) {
              try {
                client.postMessage({
                  type: 'GVONE_INLINE_REPLY',
                  conversationId,
                  messageId,
                  replyText,
                });
              } catch {
                // Ignore
              }
            }
            return undefined;
          }
          if (self.clients.openWindow) {
            const params = new URLSearchParams();
            params.set('chat', conversationId);
            params.set('reply', replyText);
            return self.clients.openWindow(`./?${params.toString()}`);
          }
          return undefined;
        }),
      ])
    );
    return;
  }

  if (kind === 'call') {
    const callAction = action === 'answer' || action === 'decline' ? action : 'open';
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.postMessage({
              type: 'GVONE_CALL_ACTION',
              action: callAction,
              callId,
              callType,
              conversationId,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow && callAction !== 'decline') {
          const params = new URLSearchParams();
          if (conversationId) params.set('chat', conversationId);
          if (callId) params.set('call', callId);
          params.set('callAction', callAction);
          if (callType) params.set('callType', callType);
          return self.clients.openWindow(`./?${params.toString()}`);
        }
        return undefined;
      })
    );
    return;
  }

  if (kind === 'missed_call') {
    const callAction = action === 'callback' ? 'callback' : 'open_chat';
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            if (callAction === 'callback') {
              client.postMessage({
                type: 'GVONE_CALL_ACTION',
                action: 'callback',
                callId,
                callType,
                conversationId,
              });
            } else if (conversationId) {
              client.postMessage({
                type: 'GVONE_OPEN_CONVERSATION',
                conversationId,
                messageId,
              });
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          const params = new URLSearchParams();
          if (conversationId) params.set('chat', conversationId);
          if (callAction === 'callback') {
            params.set('callAction', 'callback');
            if (callType) params.set('callType', callType);
          }
          const query = params.toString();
          return self.clients.openWindow(query ? `./?${query}` : './');
        }
        return undefined;
      })
    );
    return;
  }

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
