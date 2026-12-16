import { apiClient, extractApiError } from './apiClient';
import { CostState, TransportPayer } from './marketplaceService';

export interface NegotiationRecord {
  negotiation_id: number;
  conversation_id: number;
  request_id: number;
  offer_id: number | null;
  proposer_user_id: string;
  recipient_user_id: string;
  proposer_role: 'farmer' | 'buyer';
  previous_offer_version: number;
  proposed_qty_kg: number;
  original_unit: string;
  proposed_price_per_kg_paise: number;
  proposed_price_per_kg_inr: number;
  gross_value_paise: number;
  gross_value_inr: number;
  transport_payer: TransportPayer;
  transport_cost_paise: number | null;
  transport_cost_inr: number | null;
  transport_cost_state: CostState;
  handling_cost_paise: number | null;
  handling_cost_inr: number | null;
  handling_cost_state: CostState;
  other_charges_paise: number | null;
  other_charges_inr: number | null;
  other_charges_state: CostState;
  estimated_farmer_net_paise: number | null;
  estimated_farmer_net_inr: number | null;
  estimated_buyer_total_paise: number | null;
  estimated_buyer_total_inr: number | null;
  has_unknown_costs: boolean;
  delivery_preference: string;
  proposed_date: string;
  explanation: string;
  expires_at: string | null;
  status:
    | 'pending'
    | 'countered'
    | 'provisionally_accepted'
    | 'declined'
    | 'withdrawn'
    | 'superseded'
    | 'expired'
    | 'invalidated';
  version: number;
  responded_by_user_id: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageRecord {
  message_id: number;
  conversation_id: number;
  sender_user_id: string;
  message_type: 'text' | 'image' | 'counteroffer' | 'system';
  body: string;
  attachment_id: string | null;
  attachment_url: string | null;
  negotiation_id: number | null;
  negotiation: NegotiationRecord | null;
  offer_id: number | null;
  delivery_status: 'sent' | 'delivered' | 'read';
  is_read: boolean;
  delivered_at: string | null;
  read_at: string | null;
  edited_at: string | null;
  created_at: string;
}

export interface ConversationContext {
  request_id: number | null;
  request_type: 'sell' | 'buy' | null;
  request_status: string | null;
  commodity: string;
  variety: string;
  requested_qty_kg: number;
  remaining_qty_kg: number;
  expected_price_per_kg_inr: number | null;
  location_label: string;
  request_expires_at: string | null;
  listing_id: number | null;
  listing_status: string | null;
  listing_photo: string | null;
  current_offer: {
    offer_id: number;
    status: string;
    version: number;
    offered_qty_kg: number;
    price_per_kg_inr: number;
    estimated_farmer_net_inr: number | null;
    estimated_buyer_total_inr: number | null;
  } | null;
}

export interface ConversationSummary {
  conversation_id: number;
  farmer_user_id: string;
  buyer_user_id: string;
  partner: {
    user_id: string;
    display_name: string;
    category: string;
    approx_location: string;
    verification_status: string;
    role: 'farmer' | 'buyer';
    is_online: boolean;
  };
  request_id: number | null;
  listing_id: number | null;
  offer_id: number | null;
  match_id: number | null;
  commodity: string;
  status: string;
  last_message_preview: string;
  last_message_at: string;
  unread_count: number;
  pending_counteroffers: number;
  is_blocked: boolean;
  blocked_by_me: boolean;
  context: ConversationContext;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetailResponse {
  conversation: ConversationSummary;
  messages: ChatMessageRecord[];
  negotiations: NegotiationRecord[];
  has_more: boolean;
}

export async function openConversation(payload: {
  request_id?: number | null;
  listing_id?: number | null;
  offer_id?: number | null;
  match_id?: number | null;
  partner_user_id?: string | null;
}): Promise<ConversationSummary> {
  try {
    const { data } = await apiClient.post<{ conversation: ConversationSummary }>(
      '/api/marketplace/chat/conversations',
      payload
    );
    return data.conversation;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not open conversation.');
  }
}

export async function fetchConversations(search = ''): Promise<ConversationSummary[]> {
  const { data } = await apiClient.get<{ items: ConversationSummary[] }>(
    '/api/marketplace/chat/conversations',
    { params: search ? { search } : {} }
  );
  return data.items ?? [];
}

export async function fetchConversationDetail(
  conversationId: number,
  beforeId?: number,
  limit = 50
): Promise<ConversationDetailResponse> {
  try {
    const { data } = await apiClient.get<ConversationDetailResponse>(
      `/api/marketplace/chat/conversations/${conversationId}`,
      { params: { ...(beforeId ? { before_id: beforeId } : {}), limit } }
    );
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not load conversation.');
  }
}

export async function sendChatMessage(
  conversationId: number,
  payload: {
    body?: string;
    message_type?: 'text' | 'image';
    attachment_id?: string | null;
    idempotency_key?: string;
  }
): Promise<{ message: ChatMessageRecord; duplicate: boolean }> {
  try {
    const { data } = await apiClient.post<{ message: ChatMessageRecord; duplicate: boolean }>(
      `/api/marketplace/chat/conversations/${conversationId}/messages`,
      payload
    );
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not send message.');
  }
}

export async function markConversationRead(conversationId: number): Promise<void> {
  await apiClient.post(`/api/marketplace/chat/conversations/${conversationId}/read`);
}

export async function uploadChatAttachment(
  conversationId: number,
  file: File,
  onProgress?: (pct: number) => void
): Promise<{ attachment_id: string; url: string; content_type: string; size_bytes: number }> {
  const formData = new FormData();
  formData.append('file', file);
  try {
    const { data } = await apiClient.post<{
      attachment_id: string;
      url: string;
      content_type: string;
      size_bytes: number;
    }>(`/api/marketplace/chat/conversations/${conversationId}/attachments`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (ev) => {
        if (onProgress && ev.total) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      },
    });
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not upload photo.');
  }
}

export async function createCounteroffer(
  conversationId: number,
  payload: {
    offer_id?: number | null;
    quantity: number;
    unit: string;
    price_per_kg_inr: number;
    transport_payer: TransportPayer;
    transport_cost_inr?: number | null;
    transport_cost_state: CostState;
    handling_cost_inr?: number | null;
    handling_cost_state: CostState;
    other_charges_inr?: number | null;
    other_charges_state?: CostState;
    delivery_preference?: string;
    proposed_date?: string;
    explanation?: string;
    expires_in_hours?: number;
  }
): Promise<{ negotiation: NegotiationRecord; message: ChatMessageRecord }> {
  try {
    const { data } = await apiClient.post<{
      negotiation: NegotiationRecord;
      message: ChatMessageRecord;
    }>(`/api/marketplace/chat/conversations/${conversationId}/counteroffers`, payload);
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not submit counteroffer.');
  }
}

export async function respondCounteroffer(
  negotiationId: number,
  action: 'accept' | 'decline',
  expectedVersion: number
): Promise<{ negotiation: NegotiationRecord; message: ChatMessageRecord }> {
  try {
    const { data } = await apiClient.post<{
      negotiation: NegotiationRecord;
      message: ChatMessageRecord;
    }>(`/api/marketplace/chat/negotiations/${negotiationId}/respond`, {
      action,
      expected_version: expectedVersion,
    });
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || `Could not ${action} counteroffer.`);
  }
}

export async function withdrawCounteroffer(
  negotiationId: number
): Promise<{ negotiation: NegotiationRecord; message: ChatMessageRecord }> {
  try {
    const { data } = await apiClient.post<{
      negotiation: NegotiationRecord;
      message: ChatMessageRecord;
    }>(`/api/marketplace/chat/negotiations/${negotiationId}/withdraw`);
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not withdraw counteroffer.');
  }
}

export async function blockConversationPartner(conversationId: number, reason = ''): Promise<void> {
  try {
    await apiClient.post(`/api/marketplace/chat/conversations/${conversationId}/block`, { reason });
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not block user.');
  }
}

export async function unblockConversationPartner(conversationId: number): Promise<void> {
  try {
    await apiClient.post(`/api/marketplace/chat/conversations/${conversationId}/unblock`);
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not unblock user.');
  }
}

export async function reportConversation(
  conversationId: number,
  payload: { reason: string; details?: string; message_id?: number; negotiation_id?: number }
): Promise<void> {
  try {
    await apiClient.post(`/api/marketplace/chat/conversations/${conversationId}/report`, payload);
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not submit report.');
  }
}
