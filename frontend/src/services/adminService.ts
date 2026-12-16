import { apiClient, extractApiError } from './apiClient';

export interface AdminDashboardStats {
  total_farmers: number;
  total_buyers: number;
  active_accounts: number;
  suspended_accounts: number;
  pending_verification_requests: number;
  active_listings: number;
  reported_listings: number;
  active_sell_requests: number;
  active_buy_requests: number;
  successful_matches: number;
  active_offers: number;
  pending_deals: number;
  confirmed_deals: number;
  completed_deals: number;
  cancelled_deals: number;
  pending_disputes: number;
  open_risk_events: number;
  open_reports: number;
  notifications_sent: number;
  notifications_pending: number;
}

export async function submitVerificationRequest(payload: {
  requested_role: 'farmer' | 'buyer';
  business_or_farm_name: string;
  district: string;
  identity_summary: string;
  contact_note?: string;
  is_adult_confirmed: boolean;
}): Promise<{ verification_id: number; status: string }> {
  try {
    const { data } = await apiClient.post<{ verification_id: number; status: string }>(
      '/api/marketplace/verification/request',
      payload
    );
    return data;
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not submit verification request.');
  }
}

export async function fetchMyVerifications(): Promise<Array<Record<string, unknown>>> {
  const { data } = await apiClient.get<{ items: Array<Record<string, unknown>> }>(
    '/api/marketplace/verification/mine'
  );
  return data.items ?? [];
}

export async function fetchAdminDashboard(): Promise<{ stats: AdminDashboardStats; admin_role: string }> {
  const { data } = await apiClient.get<{ stats: AdminDashboardStats; admin_role: string }>('/api/admin/dashboard');
  return data;
}

export async function fetchAdminUsers(search = '', role = ''): Promise<Array<Record<string, unknown>>> {
  const { data } = await apiClient.get<{ items: Array<Record<string, unknown>> }>('/api/admin/users', {
    params: { search, role },
  });
  return data.items ?? [];
}

export async function updateAdminUserStatus(
  userId: string,
  account_status: 'active' | 'restricted' | 'suspended',
  reason: string
): Promise<void> {
  try {
    await apiClient.post(`/api/admin/users/${userId}/status`, { account_status, reason });
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not update account status.');
  }
}

export async function fetchAdminVerifications(status = ''): Promise<Array<Record<string, unknown>>> {
  const { data } = await apiClient.get<{ items: Array<Record<string, unknown>> }>('/api/admin/verifications', {
    params: status ? { status } : {},
  });
  return data.items ?? [];
}

export async function reviewAdminVerification(
  verificationId: number,
  status: 'under_review' | 'verified' | 'rejected' | 'verification_revoked',
  review_notes: string
): Promise<void> {
  try {
    await apiClient.post(`/api/admin/verifications/${verificationId}/review`, { status, review_notes });
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not review verification.');
  }
}

export async function fetchAdminListings(): Promise<Array<Record<string, unknown>>> {
  const { data } = await apiClient.get<{ items: Array<Record<string, unknown>> }>('/api/admin/listings');
  return data.items ?? [];
}

export async function moderateAdminListing(
  listingId: number,
  moderation_status: 'approved' | 'flagged' | 'hidden' | 'removed',
  reason: string
): Promise<void> {
  try {
    await apiClient.post(`/api/admin/listings/${listingId}/moderate`, { moderation_status, reason });
  } catch (err) {
    throw new Error(extractApiError(err).message || 'Could not moderate listing.');
  }
}

export async function fetchAdminRiskEvents(): Promise<Array<Record<string, unknown>>> {
  const { data } = await apiClient.get<{ items: Array<Record<string, unknown>> }>('/api/admin/risk-events');
  return data.items ?? [];
}

export async function reviewAdminRiskEvent(
  riskId: number,
  status: 'reviewed' | 'dismissed' | 'confirmed',
  notes: string
): Promise<void> {
  await apiClient.post(`/api/admin/risk-events/${riskId}/review`, { status, notes });
}

export async function fetchAdminDisputes(): Promise<Array<Record<string, unknown>>> {
  const { data } = await apiClient.get<{ items: Array<Record<string, unknown>> }>('/api/admin/disputes');
  return data.items ?? [];
}

export async function resolveAdminDispute(
  disputeId: number,
  status: 'open' | 'under_review' | 'awaiting_participant_response' | 'resolved' | 'dismissed' | 'escalated',
  resolution_notes: string
): Promise<void> {
  await apiClient.post(`/api/admin/disputes/${disputeId}/resolve`, { status, resolution_notes });
}

export async function fetchAdminAuditLogs(): Promise<Array<Record<string, unknown>>> {
  const { data } = await apiClient.get<{ items: Array<Record<string, unknown>> }>('/api/admin/audit-logs');
  return data.items ?? [];
}

export async function fetchAdminSystemHealth(): Promise<Record<string, unknown>> {
  const { data } = await apiClient.get<{ health: Record<string, unknown> }>('/api/admin/system-health');
  return data.health ?? {};
}
