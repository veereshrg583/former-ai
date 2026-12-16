import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  acknowledgeNotificationDelivery,
  archiveNotification,
  fetchNotificationPreferences,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  MarketplaceNotification,
  NotificationPreferences,
  updateNotificationPreferences,
} from '@/services/notificationService';

export type WsConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export interface ChatWsEvent {
  event: 'chat_message' | 'chat_delivered' | 'chat_read' | 'chat_typing' | 'negotiation_update';
  conversation_id?: number;
  message?: Record<string, unknown>;
  negotiation?: Record<string, unknown>;
  user_id?: string;
  is_typing?: boolean;
  read_at?: string;
  reader_user_id?: string;
  message_id?: number;
  receivedAt: number;
}

interface NotificationContextValue {
  connectionStatus: WsConnectionStatus;
  notifications: MarketplaceNotification[];
  unreadCount: number;
  liveToasts: MarketplaceNotification[];
  preferences: NotificationPreferences | null;
  lastEventAt: number;
  lastChatEvent: ChatWsEvent | null;
  sendTypingIndicator: (conversationId: number, isTyping: boolean) => void;
  dismissToast: (notificationId: number) => void;
  refreshNotifications: () => Promise<void>;
  markRead: (notificationId: number) => Promise<void>;
  markAllRead: () => Promise<void>;
  archive: (notificationId: number) => Promise<void>;
  savePreferences: (payload: Partial<NotificationPreferences>) => Promise<NotificationPreferences>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Respect browser autoplay restrictions silently
  }
}

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const activeRole = user?.active_role;

  const [connectionStatus, setConnectionStatus] = useState<WsConnectionStatus>('disconnected');
  const [notifications, setNotifications] = useState<MarketplaceNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveToasts, setLiveToasts] = useState<MarketplaceNotification[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [lastEventAt, setLastEventAt] = useState<number>(0);
  const [lastChatEvent, setLastChatEvent] = useState<ChatWsEvent | null>(null);

  const highestIdRef = useRef<number>(0);
  const seenIdsRef = useRef<Set<number>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);

  const sendTypingIndicator = useCallback((conversationId: number, isTyping: boolean) => {
    const sock = wsRef.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      sock.send(JSON.stringify({ type: 'typing', conversation_id: conversationId, is_typing: isTyping }));
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated || !activeRole) return;
    try {
      const res = await fetchNotifications({ role: activeRole, tab: 'all', limit: 30, offset: 0 });
      setNotifications(res.items);
      setUnreadCount(res.unread_count);
      for (const item of res.items) {
        seenIdsRef.current.add(item.notification_id);
        if (item.notification_id > highestIdRef.current) {
          highestIdRef.current = item.notification_id;
        }
      }
    } catch {
      // Keep existing state on temporary offline error
    }
  }, [isAuthenticated, activeRole]);

  const recoverMissed = useCallback(async () => {
    if (!isAuthenticated || !activeRole || highestIdRef.current <= 0) return;
    try {
      const res = await fetchNotifications({
        role: activeRole,
        tab: 'all',
        since_id: highestIdRef.current,
        limit: 50,
      });
      if (res.items.length > 0) {
        setNotifications((prev) => {
          const merged = [...res.items, ...prev];
          const seen = new Set<number>();
          return merged.filter((m) => {
            if (seen.has(m.notification_id)) return false;
            seen.add(m.notification_id);
            return true;
          });
        });
        setUnreadCount(res.unread_count);
        for (const item of res.items) {
          seenIdsRef.current.add(item.notification_id);
          if (item.notification_id > highestIdRef.current) {
            highestIdRef.current = item.notification_id;
          }
        }
        setLastEventAt(Date.now());
      }
    } catch {
      // ignore
    }
  }, [isAuthenticated, activeRole]);

  useEffect(() => {
    if (!isAuthenticated || !user) {
      setNotifications([]);
      setUnreadCount(0);
      setLiveToasts([]);
      setPreferences(null);
      setConnectionStatus('disconnected');
      highestIdRef.current = 0;
      seenIdsRef.current.clear();
      return;
    }

    void refreshNotifications();
    void fetchNotificationPreferences().then(setPreferences).catch(() => {});
  }, [isAuthenticated, user, activeRole, refreshNotifications]);

  // Authenticated WebSocket Connection with Heartbeat & Bounded Exponential Backoff
  useEffect(() => {
    if (!isAuthenticated || !user) return;

    let closedByCleanup = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByCleanup) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/api/notifications/ws`;
      ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setConnectionStatus('connected');
        void recoverMissed();
        heartbeatTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 25000);
      };

      ws.onmessage = (ev) => {
        if (ev.data === 'pong') return;
        try {
          const payload = JSON.parse(ev.data) as {
            event?: string;
            notification?: MarketplaceNotification;
            conversation_id?: number;
            message?: Record<string, unknown>;
            negotiation?: Record<string, unknown>;
            user_id?: string;
            is_typing?: boolean;
            read_at?: string;
            reader_user_id?: string;
            message_id?: number;
          };
          if (
            payload.event === 'chat_message' ||
            payload.event === 'chat_delivered' ||
            payload.event === 'chat_read' ||
            payload.event === 'chat_typing' ||
            payload.event === 'negotiation_update'
          ) {
            setLastChatEvent({
              event: payload.event,
              conversation_id: payload.conversation_id,
              message: payload.message,
              negotiation: payload.negotiation,
              user_id: payload.user_id,
              is_typing: payload.is_typing,
              read_at: payload.read_at,
              reader_user_id: payload.reader_user_id,
              message_id: payload.message_id,
              receivedAt: Date.now(),
            });
            if (payload.event !== 'chat_typing') {
              setLastEventAt(Date.now());
            }
          } else if (payload.event === 'notification' && payload.notification) {
            const notif = payload.notification;
            if (seenIdsRef.current.has(notif.notification_id)) return;
            seenIdsRef.current.add(notif.notification_id);
            if (notif.notification_id > highestIdRef.current) {
              highestIdRef.current = notif.notification_id;
            }

            // Acknowledge delivery to backend
            void acknowledgeNotificationDelivery(notif.notification_id).catch(() => {});

            // Update state if relevant to active role or 'all'
            if (!activeRole || notif.target_role === 'all' || notif.target_role === activeRole) {
              setNotifications((prev) => [notif, ...prev]);
              if (!notif.is_read) {
                setUnreadCount((c) => c + 1);
                const viewingSameConv =
                  window.location.hash.startsWith('#messages') &&
                  notif.data?.conversation_id &&
                  Number(sessionStorage.getItem('agripulse_active_conv')) === Number(notif.data.conversation_id);
                if (!viewingSameConv) {
                  setLiveToasts((prev) => [notif, ...prev].slice(0, 4));
                  window.setTimeout(() => {
                    setLiveToasts((prev) => prev.filter((t) => t.notification_id !== notif.notification_id));
                  }, 6000);
                  if (notif.data?.sound_allowed && notif.priority === 'high') {
                    playGentleChime();
                  }
                }
              }
              setLastEventAt(Date.now());
            }
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (heartbeatTimer) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (closedByCleanup) {
          setConnectionStatus('disconnected');
          return;
        }
        setConnectionStatus('reconnecting');
        const delayMs = Math.min(15000, 1000 * Math.pow(2, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      if (ws) ws.close();
      wsRef.current = null;
      setConnectionStatus('disconnected');
    };
  }, [isAuthenticated, user, activeRole, recoverMissed]);

  const dismissToast = useCallback((notificationId: number) => {
    setLiveToasts((prev) => prev.filter((t) => t.notification_id !== notificationId));
  }, []);

  const markRead = useCallback(async (notificationId: number) => {
    const updated = await markNotificationRead(notificationId);
    setNotifications((prev) =>
      prev.map((n) => (n.notification_id === notificationId ? updated : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    setLiveToasts((prev) => prev.filter((t) => t.notification_id !== notificationId));
  }, []);

  const markAllRead = useCallback(async () => {
    await markAllNotificationsRead(activeRole);
    setNotifications((prev) =>
      prev.map((n) => (n.status === 'unread' ? { ...n, is_read: true, status: 'read' } : n))
    );
    setUnreadCount(0);
    setLiveToasts([]);
  }, [activeRole]);

  const archive = useCallback(async (notificationId: number) => {
    const target = notifications.find((n) => n.notification_id === notificationId);
    await archiveNotification(notificationId);
    setNotifications((prev) => prev.filter((n) => n.notification_id !== notificationId));
    if (target && target.status === 'unread') {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setLiveToasts((prev) => prev.filter((t) => t.notification_id !== notificationId));
  }, [notifications]);

  const savePreferences = useCallback(async (payload: Partial<NotificationPreferences>) => {
    const updated = await updateNotificationPreferences(payload);
    setPreferences(updated);
    return updated;
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        connectionStatus,
        notifications,
        unreadCount,
        liveToasts,
        preferences,
        lastEventAt,
        lastChatEvent,
        sendTypingIndicator,
        dismissToast,
        refreshNotifications,
        markRead,
        markAllRead,
        archive,
        savePreferences,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}
