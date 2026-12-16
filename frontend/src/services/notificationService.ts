import { apiClient, extractApiError } from './apiClient';

export interface MarketplaceNotification {
  notification_id: number;
  user_id: string;
  target_role: 'farmer' | 'buyer' | 'all';
  sender_user_id: string | null;
  category: 'requests' | 'updates' | 'system';
  notification_type: string;
  related_request_id: number | null;
  related_match_id: number | null;
  title: string;
  body: string;
  data: {
    commodity?: string;
    variety?: string;
    quantity_kg?: number;
    price_per_kg_inr?: number | null;
    location_label?: string;
    delivery_preference?: string;
    quality_grade?: string;
    expires_at?: string | null;
    request_status?: string;
    sender_name?: string;
    distance_km?: number | null;
    match_tier?: string;
    quiet_hours?: boolean;
    sound_allowed?: boolean;
    conversation_id?: number;
  };
  priority: 'high' | 'normal' | 'low';
  status: 'unread' | 'read' | 'archived' | 'expired';
  is_read: boolean;
  delivery_status: string;
  read_at: string | null;
  expires_at: string | null;
  action_url: string;
  created_at: string;
}

export interface NotificationPreferences {
  user_id: string;
  marketplace_enabled: boolean;
  sound_enabled: boolean;
  sell_request_alerts: boolean;
  buy_request_alerts: boolean;
  direct_inquiry_alerts: boolean;
  status_update_alerts: boolean;
  quiet_hours_enabled: boolean;
  quiet_start_hhmm: string;
  quiet_end_hhmm: string;
  push_enabled: boolean;
  updated_at: string;
}

export interface NotificationsListResponse {
  total: number;
  unread_count: number;
  items: MarketplaceNotification[];
}

export async function fetchNotifications(params: {
  role?: 'farmer' | 'buyer';
  tab?: 'all' | 'unread' | 'requests' | 'updates' | 'system' | 'archived';
  since_id?: number;
  limit?: number;
  offset?: number;
}): Promise<NotificationsListResponse> {
  const { data } = await apiClient.get<NotificationsListResponse>('/api/notifications', { params });
  return data;
}

export async function markNotificationRead(notificationId: number): Promise<MarketplaceNotification> {
  const { data } = await apiClient.post<{ notification: MarketplaceNotification }>(
    `/api/notifications/${notificationId}/read`
  );
  return data.notification;
}

export async function markAllNotificationsRead(role?: 'farmer' | 'buyer'): Promise<number> {
  const { data } = await apiClient.post<{ marked_read: number }>(
    '/api/notifications/read-all',
    null,
    { params: role ? { role } : {} }
  );
  return data.marked_read;
}

export async function archiveNotification(notificationId: number): Promise<MarketplaceNotification> {
  const { data } = await apiClient.post<{ notification: MarketplaceNotification }>(
    `/api/notifications/${notificationId}/archive`
  );
  return data.notification;
}

export async function acknowledgeNotificationDelivery(notificationId: number): Promise<void> {
  await apiClient.post(`/api/notifications/${notificationId}/ack`);
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  const { data } = await apiClient.get<{ preferences: NotificationPreferences }>(
    '/api/notifications/preferences'
  );
  return data.preferences;
}

export async function updateNotificationPreferences(
  payload: Partial<NotificationPreferences>
): Promise<NotificationPreferences> {
  try {
    const { data } = await apiClient.put<{ preferences: NotificationPreferences }>(
      '/api/notifications/preferences',
      payload
    );
    return data.preferences;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not save notification preferences.');
  }
}

export async function fetchVapidPublicKey(): Promise<{ configured: boolean; public_key: string | null }> {
  const { data } = await apiClient.get<{ configured: boolean; public_key: string | null }>(
    '/api/notifications/push/vapid-key'
  );
  return data;
}

export async function subscribePushNotifications(sub: {
  endpoint: string;
  p256dh: string;
  auth_key: string;
}): Promise<void> {
  await apiClient.post('/api/notifications/push/subscribe', sub);
}

export async function unsubscribePushNotifications(endpoint: string): Promise<void> {
  await apiClient.post('/api/notifications/push/unsubscribe', { endpoint });
}
