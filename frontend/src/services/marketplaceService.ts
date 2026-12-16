import { apiClient, extractApiError } from './apiClient';

export interface ProductListing {
  listing_id: number;
  commodity_id: string;
  commodity: string;
  category: string;
  product_name: string;
  variety: string;
  description: string;
  photos: string[];
  available_qty_kg: number;
  reserved_qty_kg: number;
  unallocated_qty_kg: number;
  original_unit: string;
  price_per_kg_paise: number;
  price_per_kg_inr: number;
  min_order_qty_kg: number;
  quality_grade: string;
  harvest_date: string;
  approximate_location: string;
  district: string;
  state: string;
  delivery_preference: string;
  status: 'draft' | 'active' | 'paused' | 'unavailable' | 'expired' | 'archived';
  expires_at: string | null;
  seller_display_name: string;
  seller_verification_status: string;
  created_at: string;
  updated_at: string;
}

export interface TradeRequestRecord {
  request_id: number;
  creator_role: 'farmer' | 'buyer';
  request_type: 'sell' | 'buy';
  related_listing_id: number | null;
  commodity: string;
  category: string;
  variety: string;
  requested_qty_kg: number;
  remaining_qty_kg: number;
  original_unit: string;
  expected_price_per_kg_inr: number | null;
  min_acceptable_price_per_kg_inr: number | null;
  max_budget_inr: number | null;
  quality_grade: string;
  district: string;
  location_label: string;
  search_radius_km: number;
  delivery_preference: string;
  allow_partial_fulfillment: boolean;
  required_date: string;
  expires_at: string | null;
  notes: string;
  status: 'draft' | 'open' | 'cancelled' | 'expired' | 'closed';
  created_at: string;
  updated_at: string;
  listing_product_name?: string;
}

export interface UploadedImageInfo {
  image_id: string;
  url: string;
  content_type: string;
  size_bytes: number;
  width: number;
  height: number;
}

export async function uploadProductImage(file: File): Promise<UploadedImageInfo> {
  const formData = new FormData();
  formData.append('file', file);
  try {
    const { data } = await apiClient.post<UploadedImageInfo>('/api/marketplace/images', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Image upload failed.');
  }
}

export async function deleteProductImage(urlOrFilename: string): Promise<void> {
  const filename = urlOrFilename.split('/').pop() || urlOrFilename;
  await apiClient.delete(`/api/marketplace/images/${encodeURIComponent(filename)}`);
}

export async function fetchFarmerListings(): Promise<ProductListing[]> {
  const { data } = await apiClient.get<{ items: ProductListing[] }>('/api/marketplace/listings/mine');
  return data.items ?? [];
}

export async function createProductListing(payload: {
  commodity: string;
  category?: string;
  product_name: string;
  variety?: string;
  description?: string;
  photos?: string[];
  available_quantity: number;
  unit: string;
  price_per_kg_inr: number;
  min_order_quantity?: number;
  quality_grade?: string;
  harvest_date?: string;
  district?: string;
  approximate_location?: string;
  delivery_preference?: string;
  status?: 'draft' | 'active';
  expires_at?: string | null;
  idempotency_key?: string;
}): Promise<ProductListing> {
  try {
    const { data } = await apiClient.post<{ listing: ProductListing }>('/api/marketplace/listings', payload);
    return data.listing;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not create listing.');
  }
}

export async function updateProductListing(
  listingId: number,
  payload: Partial<{
    product_name: string;
    variety: string;
    description: string;
    photos: string[];
    available_quantity: number;
    unit: string;
    price_per_kg_inr: number;
    min_order_quantity: number;
    quality_grade: string;
    approximate_location: string;
    delivery_preference: string;
    status: string;
  }>
): Promise<ProductListing> {
  try {
    const { data } = await apiClient.patch<{ listing: ProductListing }>(
      `/api/marketplace/listings/${listingId}`,
      payload
    );
    return data.listing;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not update listing.');
  }
}

export async function fetchPublicListings(params: {
  search?: string;
  category?: string;
  district?: string;
  min_price_inr?: number;
  max_price_inr?: number;
  min_qty_kg?: number;
  quality_grade?: string;
  delivery_preference?: string;
  sort_by?: string;
  limit?: number;
  offset?: number;
}): Promise<{ total: number; items: ProductListing[] }> {
  const { data } = await apiClient.get<{ total: number; items: ProductListing[] }>(
    '/api/marketplace/listings',
    { params }
  );
  return { total: data.total ?? 0, items: data.items ?? [] };
}

export interface MatchingPreferences {
  user_id: string;
  marketplace_role: 'farmer' | 'buyer';
  preferred_commodities: string[];
  min_qty_kg: number | null;
  max_qty_kg: number | null;
  preferred_radius_km: number;
  discovery_enabled: boolean;
  matching_available: boolean;
  delivery_preference: string;
  district: string;
  state: string;
  approx_area: string;
  latitude: number | null;
  longitude: number | null;
  has_coordinates: boolean;
  location_source: string;
  location_accuracy_m: number | null;
  location_updated_at: string | null;
  updated_at: string;
}

export interface MatchResultItem {
  match_id: number;
  request_id: number;
  matched_user_id: string;
  matched_role: 'farmer' | 'buyer';
  related_listing_id: number | null;
  related_opposite_request_id: number | null;
  distance_km: number | null;
  match_score: number;
  match_tier: 'active_demand' | 'confirmed_listing' | 'active_supply' | 'preference';
  status: string;
  reasons: string[];
  matched_display_name: string;
  matched_category: string;
  matched_district: string;
  matched_location_label: string;
  matched_verification_status: string;
  matched_available_qty_kg: number | null;
  matched_price_per_kg_inr: number | null;
  matched_variety: string;
  matched_quality_grade: string;
  matched_delivery_preference: string;
  expires_at: string | null;
}

export interface RequestMatchingResponse {
  request_id: number;
  request_status?: string;
  matching_status: 'searching' | 'matches_found' | 'no_matches' | 'withdrawn' | 'expired';
  search_radius_km?: number;
  match_count: number;
  matches: MatchResultItem[];
}

export interface IncomingMatchItem {
  match_id: number;
  request_id: number;
  request_type: 'sell' | 'buy';
  request_status: string;
  match_status: string;
  match_tier: string;
  match_score: number;
  distance_km: number | null;
  reasons: string[];
  sender_display_name: string;
  sender_verification_status: string;
  commodity: string;
  variety: string;
  requested_qty_kg: number;
  expected_price_per_kg_inr: number | null;
  max_budget_inr: number | null;
  quality_grade: string;
  delivery_preference: string;
  location_label: string;
  expires_at: string | null;
  notes: string;
  created_at: string;
}

export async function createSellRequest(payload: {
  related_listing_id?: number | null;
  commodity: string;
  category?: string;
  variety?: string;
  quantity: number;
  unit: string;
  expected_price_per_kg_inr: number;
  min_acceptable_price_per_kg_inr?: number | null;
  quality_grade?: string;
  district?: string;
  pickup_location?: string;
  radius_km?: number;
  delivery_preference?: string;
  expires_at?: string | null;
  notes?: string;
  status?: 'draft' | 'open';
  idempotency_key?: string;
}): Promise<{ request: TradeRequestRecord; matching?: RequestMatchingResponse; message: string }> {
  try {
    const { data } = await apiClient.post<{
      request: TradeRequestRecord;
      matching?: RequestMatchingResponse;
      message: string;
    }>('/api/marketplace/requests/sell', payload);
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not create selling request.');
  }
}

export async function createBuyRequest(payload: {
  related_listing_id?: number | null;
  commodity: string;
  category?: string;
  variety?: string;
  required_quantity: number;
  unit: string;
  preferred_price_per_kg_inr: number;
  max_total_budget_inr?: number | null;
  quality_grade?: string;
  required_date?: string;
  district?: string;
  purchase_location?: string;
  radius_km?: number;
  delivery_preference?: string;
  allow_partial_fulfillment?: boolean;
  expires_at?: string | null;
  notes?: string;
  status?: 'draft' | 'open';
  idempotency_key?: string;
}): Promise<{ request: TradeRequestRecord; matching?: RequestMatchingResponse; message: string }> {
  try {
    const { data } = await apiClient.post<{
      request: TradeRequestRecord;
      matching?: RequestMatchingResponse;
      message: string;
    }>('/api/marketplace/requests/buy', payload);
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not create purchase request.');
  }
}

export async function createListingInquiry(payload: {
  related_listing_id: number;
  commodity: string;
  variety?: string;
  required_quantity: number;
  unit: string;
  preferred_price_per_kg_inr: number;
  required_date?: string;
  purchase_location?: string;
  delivery_preference?: string;
  notes?: string;
  idempotency_key?: string;
}): Promise<{ inquiry: TradeRequestRecord; message: string }> {
  try {
    const { data } = await apiClient.post<{ inquiry: TradeRequestRecord; message: string }>(
      '/api/marketplace/inquiries',
      payload
    );
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not submit inquiry.');
  }
}

export async function fetchMyRequests(requestType?: 'sell' | 'buy'): Promise<TradeRequestRecord[]> {
  const { data } = await apiClient.get<{ items: TradeRequestRecord[] }>(
    '/api/marketplace/requests/mine',
    { params: requestType ? { request_type: requestType } : {} }
  );
  return data.items ?? [];
}

export async function fetchFarmerInquiries(): Promise<TradeRequestRecord[]> {
  const { data } = await apiClient.get<{ items: TradeRequestRecord[] }>(
    '/api/marketplace/farmer/inquiries'
  );
  return data.items ?? [];
}

export async function cancelMarketplaceRequest(requestId: number): Promise<TradeRequestRecord> {
  try {
    const { data } = await apiClient.post<{ request: TradeRequestRecord }>(
      `/api/marketplace/requests/${requestId}/cancel`
    );
    return data.request;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not cancel request.');
  }
}

export async function fetchMatchingPreferences(role: 'farmer' | 'buyer'): Promise<MatchingPreferences> {
  const { data } = await apiClient.get<{ preferences: MatchingPreferences }>(
    `/api/marketplace/preferences/${role}`
  );
  return data.preferences;
}

export async function updateMatchingPreferences(
  role: 'farmer' | 'buyer',
  payload: Partial<{
    preferred_commodities: string[];
    preferred_radius_km: number;
    discovery_enabled: boolean;
    matching_available: boolean;
    delivery_preference: string;
    district: string;
    state: string;
    approx_area: string;
    latitude: number | null;
    longitude: number | null;
    clear_coordinates: boolean;
    location_source: string;
    location_accuracy_m: number | null;
  }>
): Promise<MatchingPreferences> {
  try {
    const { data } = await apiClient.put<{ preferences: MatchingPreferences }>(
      `/api/marketplace/preferences/${role}`,
      payload
    );
    return data.preferences;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not update matching preferences.');
  }
}

export async function runRequestMatching(requestId: number): Promise<RequestMatchingResponse> {
  try {
    const { data } = await apiClient.post<RequestMatchingResponse>(
      `/api/marketplace/requests/${requestId}/match`
    );
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not refresh matching.');
  }
}

export async function expandRequestRadius(
  requestId: number,
  radiusKm: number
): Promise<RequestMatchingResponse> {
  try {
    const { data } = await apiClient.post<RequestMatchingResponse>(
      `/api/marketplace/requests/${requestId}/expand-radius`,
      { radius_km: radiusKm }
    );
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not expand search radius.');
  }
}

export async function fetchIncomingMatches(
  role: 'farmer' | 'buyer',
  includeIgnored = false,
  statusFilter: 'active' | 'all' = 'active'
): Promise<IncomingMatchItem[]> {
  const { data } = await apiClient.get<{ items: IncomingMatchItem[] }>(
    `/api/marketplace/incoming-matches/${role}`,
    { params: { include_ignored: includeIgnored, status_filter: statusFilter } }
  );
  return data.items ?? [];
}

export async function ignoreMatchRecord(matchId: number): Promise<void> {
  await apiClient.post(`/api/marketplace/matches/${matchId}/ignore`);
}

// ---------------------------------------------------------------------------
// Phase 7: Live Bidding & Offer Management
// ---------------------------------------------------------------------------

export type CostState = 'known' | 'none' | 'unknown' | 'estimated';
export type TransportPayer = 'farmer' | 'buyer' | 'split';

export interface OfferRecord {
  offer_id: number;
  request_id: number;
  match_id: number | null;
  bidder_user_id: string;
  recipient_user_id: string;
  bidder_role: 'farmer' | 'buyer';
  bidder_display_name: string;
  bidder_category: string;
  bidder_location: string;
  bidder_verification_status: string;
  related_listing_id: number | null;
  commodity: string;
  variety: string;
  quality_grade: string;
  harvest_date: string;
  offered_qty_kg: number;
  original_unit: string;
  price_per_kg_paise: number;
  price_per_kg_inr: number;
  gross_value_paise: number;
  gross_value_inr: number;
  transport_cost_paise: number | null;
  transport_cost_inr: number | null;
  transport_cost_state: CostState;
  transport_payer: TransportPayer;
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
  delivery_preference: string;
  proposed_date: string;
  message: string;
  expires_at: string | null;
  status: string;
  version: number;
  selected_at: string | null;
  provisional_reserved_kg: number;
  created_at: string;
  updated_at: string;
  fulfillment_type?: 'full' | 'partial';
  has_unknown_costs?: boolean;
  effective_per_kg_inr?: number | null;
  rank?: number;
  is_best_recommended?: boolean;
}

export interface RequestOffersResponse {
  request_id: number;
  request_type: 'sell' | 'buy';
  commodity: string;
  requested_qty_kg: number;
  remaining_qty_kg: number;
  request_status: string;
  offers: OfferRecord[];
}

export async function submitMarketplaceOffer(payload: {
  request_id: number;
  related_listing_id?: number | null;
  variety?: string;
  quality_grade?: string;
  harvest_date?: string;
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
  delivery_preference: string;
  proposed_date?: string;
  expires_at?: string | null;
  message?: string;
  idempotency_key?: string;
}): Promise<OfferRecord> {
  try {
    const { data } = await apiClient.post<{ offer: OfferRecord }>('/api/marketplace/offers', payload);
    return data.offer;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not submit offer.');
  }
}

export async function fetchMyOffers(role: 'farmer' | 'buyer'): Promise<{
  received: OfferRecord[];
  sent: OfferRecord[];
}> {
  const { data } = await apiClient.get<{ received: OfferRecord[]; sent: OfferRecord[] }>(
    '/api/marketplace/offers/mine',
    { params: { role } }
  );
  return { received: data.received ?? [], sent: data.sent ?? [] };
}

export async function fetchOffersForRequest(requestId: number): Promise<RequestOffersResponse> {
  const { data } = await apiClient.get<RequestOffersResponse>(
    `/api/marketplace/offers/request/${requestId}`
  );
  return data;
}

export async function reviseMarketplaceOffer(
  offerId: number,
  payload: {
    expected_version: number;
    quantity?: number;
    unit?: string;
    price_per_kg_inr?: number;
    transport_payer?: TransportPayer;
    transport_cost_inr?: number | null;
    transport_cost_state?: CostState;
    handling_cost_inr?: number | null;
    handling_cost_state?: CostState;
    message?: string;
  }
): Promise<OfferRecord> {
  try {
    const { data } = await apiClient.put<{ offer: OfferRecord }>(
      `/api/marketplace/offers/${offerId}/revise`,
      payload
    );
    return data.offer;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not revise offer.');
  }
}

export async function withdrawMarketplaceOffer(offerId: number): Promise<OfferRecord> {
  try {
    const { data } = await apiClient.post<{ offer: OfferRecord }>(
      `/api/marketplace/offers/${offerId}/withdraw`
    );
    return data.offer;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not withdraw offer.');
  }
}

export async function selectOfferProvisionally(
  offerId: number,
  expectedVersion: number
): Promise<{ offer: OfferRecord; message: string }> {
  try {
    const { data } = await apiClient.post<{ offer: OfferRecord; message: string }>(
      `/api/marketplace/offers/${offerId}/select`,
      { expected_version: expectedVersion }
    );
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not select offer.');
  }
}

export async function cancelOfferSelection(offerId: number): Promise<OfferRecord> {
  try {
    const { data } = await apiClient.post<{ offer: OfferRecord }>(
      `/api/marketplace/offers/${offerId}/cancel-selection`
    );
    return data.offer;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not cancel selection.');
  }
}

export async function rejectMarketplaceOffer(offerId: number): Promise<OfferRecord> {
  try {
    const { data } = await apiClient.post<{ offer: OfferRecord }>(
      `/api/marketplace/offers/${offerId}/reject`
    );
    return data.offer;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not reject offer.');
  }
}
