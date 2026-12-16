import React, { useEffect, useState } from 'react';
import {
  Archive,
  Bell,
  BellOff,
  CheckCheck,
  CheckCircle2,
  RefreshCw,
  Settings,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import {
  fetchNotifications,
  fetchVapidPublicKey,
  MarketplaceNotification,
  subscribePushNotifications,
} from '@/services/notificationService';
import { NavPageId } from '@/types/market';

type NotifTab = 'all' | 'unread' | 'requests' | 'updates' | 'system' | 'archived';

const TABS: { id: NotifTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'requests', label: 'Marketplace Requests' },
  { id: 'updates', label: 'Request Updates' },
  { id: 'system', label: 'System' },
  { id: 'archived', label: 'Archived' },
];

interface NotificationsPageProps {
  onNavigate: (page: NavPageId) => void;
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const {
    connectionStatus,
    unreadCount,
    preferences,
    lastEventAt,
    markRead,
    markAllRead,
    archive,
    savePreferences,
  } = useNotifications();

  const [activeTab, setActiveTab] = useState<NotifTab>('all');
  const [items, setItems] = useState<MarketplaceNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showPrefs, setShowPrefs] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);

  const loadTab = async (tab: NotifTab, limit = 30) => {
    setLoading(true);
    try {
      const res = await fetchNotifications({
        role: user?.active_role,
        tab,
        limit,
        offset: 0,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTab(activeTab);
  }, [activeTab, user?.active_role, lastEventAt]);

  const handleEnableBrowserPush = async () => {
    setPushStatusMsg(null);
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      setPushStatusMsg('Browser Push is not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      setPushStatusMsg('Browser notification permission was denied. In-app live alerts remain active.');
      return;
    }
    try {
      await navigator.serviceWorker.register('/sw-notifications.js');
      const vapid = await fetchVapidPublicKey();
      if (!vapid.configured || !vapid.public_key) {
        await savePreferences({ push_enabled: true });
        setPushStatusMsg(
          'Browser permission granted and Service Worker registered. Configure VAPID_PUBLIC_KEY on the backend for closed-tab Web Push delivery.'
        );
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapid.public_key,
      });
      const json = sub.toJSON();
      await subscribePushNotifications({
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh || '',
        auth_key: json.keys?.auth || '',
      });
      await savePreferences({ push_enabled: true });
      setPushStatusMsg('Browser Push notifications enabled.');
    } catch {
      setPushStatusMsg('Could not register push subscription. In-app live alerts remain active.');
    }
  };

  const handleOpenNotification = async (n: MarketplaceNotification) => {
    if (!n.is_read) {
      await markRead(n.notification_id);
    }
    if (n.status === 'expired' || n.data?.request_status === 'cancelled' || n.data?.request_status === 'expired') {
      return;
    }
    const target = (n.action_url.replace(/^#/, '') || 'notifications') as NavPageId;
    if (target !== 'notifications') {
      onNavigate(target);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900">
              Notifications ({unreadCount} unread)
            </h1>
            <span
              data-testid="ws-connection-badge"
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                connectionStatus === 'connected'
                  ? 'bg-emerald-100 text-emerald-900'
                  : connectionStatus === 'reconnecting'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-slate-200 text-slate-700'
              }`}
            >
              {connectionStatus === 'connected' ? (
                <Wifi className="w-3 h-3" />
              ) : (
                <WifiOff className="w-3 h-3" />
              )}
              {connectionStatus === 'connected'
                ? 'Live Connected'
                : connectionStatus === 'reconnecting'
                  ? 'Reconnecting...'
                  : 'Offline'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time marketplace request alerts, updates, and notification preferences
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void markAllRead().then(() => loadTab(activeTab))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5 text-emerald-700" />
            Mark All Read
          </button>
          <button
            type="button"
            onClick={() => void loadTab(activeTab)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            data-testid="notif-prefs-toggle"
            onClick={() => setShowPrefs((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#174D35] text-white text-xs font-bold hover:bg-[#103D29] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Preferences
          </button>
        </div>
      </div>

      {/* Notification Preferences & Browser Push Panel */}
      {showPrefs && preferences && (
        <section className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Notification & Sound Preferences</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 cursor-pointer">
              <span className="font-semibold text-slate-800">Marketplace Alerts</span>
              <input
                type="checkbox"
                checked={preferences.marketplace_enabled}
                onChange={(e) => void savePreferences({ marketplace_enabled: e.target.checked })}
                className="rounded text-emerald-700"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 cursor-pointer">
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                {preferences.sound_enabled ? <Volume2 className="w-4 h-4 text-emerald-700" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                Notification Sounds
              </span>
              <input
                type="checkbox"
                checked={preferences.sound_enabled}
                onChange={(e) => void savePreferences({ sound_enabled: e.target.checked })}
                className="rounded text-emerald-700"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 cursor-pointer">
              <span className="font-semibold text-slate-800">Selling Request Alerts</span>
              <input
                type="checkbox"
                checked={preferences.sell_request_alerts}
                onChange={(e) => void savePreferences({ sell_request_alerts: e.target.checked })}
                className="rounded text-emerald-700"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 cursor-pointer">
              <span className="font-semibold text-slate-800">Purchase Request Alerts</span>
              <input
                type="checkbox"
                checked={preferences.buy_request_alerts}
                onChange={(e) => void savePreferences({ buy_request_alerts: e.target.checked })}
                className="rounded text-emerald-700"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 cursor-pointer">
              <span className="font-semibold text-slate-800">Direct Inquiry Alerts</span>
              <input
                type="checkbox"
                checked={preferences.direct_inquiry_alerts}
                onChange={(e) => void savePreferences({ direct_inquiry_alerts: e.target.checked })}
                className="rounded text-emerald-700"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 cursor-pointer">
              <span className="font-semibold text-slate-800">Quiet Hours (22:00–07:00)</span>
              <input
                type="checkbox"
                checked={preferences.quiet_hours_enabled}
                onChange={(e) => void savePreferences({ quiet_hours_enabled: e.target.checked })}
                className="rounded text-emerald-700"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="text-xs text-slate-600">
              {pushStatusMsg || 'Optional Browser Push lets you receive alerts when the tab is minimized.'}
            </div>
            <button
              type="button"
              onClick={() => void handleEnableBrowserPush()}
              className="px-4 py-2 rounded-xl border border-emerald-700 text-emerald-800 text-xs font-bold hover:bg-emerald-50 cursor-pointer"
            >
              Enable Browser Notifications
            </button>
          </div>
        </section>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
              activeTab === t.id
                ? 'bg-[#174D35] text-white border-[#174D35]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Notification List */}
      {loading ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center text-xs text-slate-500">
          Loading notifications...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center shadow-sm space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-500 mx-auto">
            <BellOff className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">No notifications in {activeTab}</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Real marketplace alerts will appear here automatically as soon as nearby requests or updates occur.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => {
            const isInactive =
              n.status === 'expired' ||
              n.data?.request_status === 'cancelled' ||
              n.data?.request_status === 'expired';

            return (
              <div
                key={n.notification_id}
                data-testid={`notif-row-${n.notification_id}`}
                className={`rounded-2xl border p-4 transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  n.status === 'unread'
                    ? 'bg-emerald-50/60 border-emerald-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {n.status === 'unread' && (
                      <span className="w-2 h-2 rounded-full bg-emerald-600" aria-label="Unread" />
                    )}
                    <span className="text-sm font-bold text-slate-900">{n.title}</span>
                    {isInactive && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold uppercase">
                        {n.data?.request_status || 'Expired'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{n.body}</p>
                  <div className="text-[11px] text-slate-400">
                    {new Date(n.created_at).toLocaleString()} · Delivery: {n.delivery_status}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isInactive && n.action_url && n.action_url !== '#notifications' && (
                    <button
                      type="button"
                      onClick={() => void handleOpenNotification(n)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#174D35] text-white text-xs font-bold hover:bg-[#103D29] cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5" /> View
                    </button>
                  )}
                  {n.status === 'unread' && (
                    <button
                      type="button"
                      onClick={() => void markRead(n.notification_id).then(() => loadTab(activeTab))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Read
                    </button>
                  )}
                  {activeTab !== 'archived' && (
                    <button
                      type="button"
                      onClick={() => void archive(n.notification_id).then(() => loadTab(activeTab))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-500 hover:bg-slate-50 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {total > items.length && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => void loadTab(activeTab, items.length + 30)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Load More ({total - items.length} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
