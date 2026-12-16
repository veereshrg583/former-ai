import { apiClient, extractApiError } from './apiClient';

export interface DealPartnerInfo {
  user_id: string;
  display_name: string;
  category: string;
  approx_location: string;
  verification_status: string;
}

export interface DealHistoryItem {
  history_id: number;
  previous_status: string;
  new_status: string;
  actor_user_id: string;
  reason: string;
  created_at: string;
}

export interface DealRecord {
  deal_id: number;
  request_id: number;
  offer_id: number;
  offer_version: number;
  listing_id: number | null;
  farmer_user_id: string;
  buyer_user_id: string;
  farmer: DealPartnerInfo;
  buyer: DealPartnerInfo;
  commodity: string;
  variety: string;
  quality_grade: string;
  agreed_qty_kg: number;
  fulfilled_qty_kg: number | null;
  original_unit: string;
  agreed_price_per_kg_paise: number;
  agreed_price_per_kg_inr: number;
  gross_value_paise: number;
  gross_value_inr: number;
  farmer_transport_inr: number | null;
  buyer_transport_inr: number | null;
  farmer_handling_inr: number;
  buyer_handling_inr: number;
  other_charges_inr: number;
  has_unknown_costs: boolean;
  estimated_farmer_net_paise: number | null;
  estimated_farmer_net_inr: number | null;
  estimated_buyer_total_paise: number | null;
  estimated_buyer_total_inr: number | null;
  transport_responsibility: string;
  delivery_preference: string;
  pickup_schedule_note: string;
  delivery_note: string;
  agreed_fulfillment_date: string;
  farmer_confirmed: boolean;
  farmer_confirmed_at: string | null;
  buyer_confirmed: boolean;
  buyer_confirmed_at: string | null;
  farmer_handover_confirmed: boolean;
  buyer_receipt_confirmed: boolean;
  reservation_qty_kg: number;
  inventory_reconciled: boolean;
  status: string;
  deal_version: number;
  confirmation_deadline: string | null;
  cancellation_reason: string;
  payment_verification_status: string;
  created_at: string;
  confirmed_at: string | null;
  completed_at: string | null;
  updated_at: string;
  history: DealHistoryItem[];
  ratings: Record<string, { score: number; review_text: string; created_at: string }>;
  disputes: Array<{
    dispute_id: number;
    reporter_user_id: string;
    reason_category: string;
    description: string;
    status: string;
    created_at: string;
  }>;
}

export async function createDealFromOffer(offerId: number, expectedOfferVersion: number): Promise<DealRecord> {
  try {
    const { data } = await apiClient.post<{ deal: DealRecord }>(
      `/api/marketplace/deals/from-offer/${offerId}`,
      { expected_offer_version: expectedOfferVersion }
    );
    return data.deal;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not create deal.');
  }
}

export async function fetchMyDeals(role: 'farmer' | 'buyer'): Promise<DealRecord[]> {
  const { data } = await apiClient.get<{ items: DealRecord[] }>('/api/marketplace/deals/mine', {
    params: { role },
  });
  return data.items ?? [];
}

export async function confirmDeal(dealId: number, expectedDealVersion: number): Promise<DealRecord> {
  try {
    const { data } = await apiClient.post<{ deal: DealRecord }>(
      `/api/marketplace/deals/${dealId}/confirm`,
      { expected_deal_version: expectedDealVersion }
    );
    return data.deal;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not confirm deal.');
  }
}

export async function updateDealStatus(dealId: number, status: string, note = ''): Promise<DealRecord> {
  try {
    const { data } = await apiClient.post<{ deal: DealRecord }>(
      `/api/marketplace/deals/${dealId}/status`,
      { status, note }
    );
    return data.deal;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not update deal status.');
  }
}

export async function completeDeal(
  dealId: number,
  fulfilledQtyKg?: number,
  note = ''
): Promise<DealRecord> {
  try {
    const { data } = await apiClient.post<{ deal: DealRecord }>(
      `/api/marketplace/deals/${dealId}/complete`,
      { ...(fulfilledQtyKg ? { fulfilled_qty_kg: fulfilledQtyKg } : {}), note }
    );
    return data.deal;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not complete deal.');
  }
}

export async function cancelDeal(dealId: number, reason: string): Promise<DealRecord> {
  try {
    const { data } = await apiClient.post<{ deal: DealRecord }>(
      `/api/marketplace/deals/${dealId}/cancel`,
      { reason }
    );
    return data.deal;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not cancel deal.');
  }
}

export async function submitDealRating(
  dealId: number,
  payload: {
    score: number;
    review_text?: string;
    product_quality_rating?: number;
    communication_rating?: number;
    reliability_rating?: number;
    fulfillment_rating?: number;
  }
): Promise<void> {
  try {
    await apiClient.post(`/api/marketplace/deals/${dealId}/rate`, payload);
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not submit rating.');
  }
}

export async function raiseDealDispute(
  dealId: number,
  payload: { reason_category: string; description: string }
): Promise<void> {
  try {
    await apiClient.post(`/api/marketplace/deals/${dealId}/dispute`, payload);
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not raise dispute.');
  }
}
