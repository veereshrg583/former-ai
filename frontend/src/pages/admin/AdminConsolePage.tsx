import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import {
  AdminDashboardStats,
  fetchAdminAuditLogs,
  fetchAdminDashboard,
  fetchAdminDisputes,
  fetchAdminListings,
  fetchAdminRiskEvents,
  fetchAdminSystemHealth,
  fetchAdminUsers,
  fetchAdminVerifications,
  moderateAdminListing,
  resolveAdminDispute,
  reviewAdminRiskEvent,
  reviewAdminVerification,
  updateAdminUserStatus,
} from '@/services/adminService';

type AdminTab = 'overview' | 'users' | 'verifications' | 'listings' | 'risk_disputes' | 'audit_health';

export const AdminConsolePage: React.FC = () => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [adminRole, setAdminRole] = useState<string>('admin');
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [userSearch, setUserSearch] = useState('');
  const [verifications, setVerifications] = useState<Array<Record<string, unknown>>>([]);
  const [listings, setListings] = useState<Array<Record<string, unknown>>>([]);
  const [riskEvents, setRiskEvents] = useState<Array<Record<string, unknown>>>([]);
  const [disputes, setDisputes] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [health, setHealth] = useState<Record<string, unknown>>({});
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const dash = await fetchAdminDashboard();
      setStats(dash.stats);
      setAdminRole(dash.admin_role);

      if (tab === 'users') {
        setUsers(await fetchAdminUsers(userSearch));
      } else if (tab === 'verifications') {
        setVerifications(await fetchAdminVerifications());
      } else if (tab === 'listings') {
        setListings(await fetchAdminListings());
      } else if (tab === 'risk_disputes') {
        const [rk, dp] = await Promise.all([
          fetchAdminRiskEvents().catch(() => []),
          fetchAdminDisputes().catch(() => []),
        ]);
        setRiskEvents(rk);
        setDisputes(dp);
      } else if (tab === 'audit_health') {
        const [au, hl] = await Promise.all([
          fetchAdminAuditLogs().catch(() => []),
          fetchAdminSystemHealth().catch(() => ({})),
        ]);
        setAuditLogs(au);
        setHealth(hl);
      }
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, [tab, userSearch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const tabs: { id: AdminTab; label: string; icon: typeof ShieldCheck }[] = [
    { id: 'overview', label: 'Overview', icon: ShieldCheck },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'verifications', label: 'Verifications', icon: BadgeCheck },
    { id: 'listings', label: 'Listings', icon: Store },
    { id: 'risk_disputes', label: 'Risk & Disputes', icon: ShieldAlert },
    { id: 'audit_health', label: 'Audit & Health', icon: Activity },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold uppercase">
            {adminRole} console
          </span>
          <h1 className="text-xl font-bold text-slate-900 mt-1">Marketplace Administration &amp; Security</h1>
          <p className="text-xs text-slate-500">
            Audited moderation, manual verification review, rule-based risk indicators, dispute resolution, and system health.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {banner && (
        <div
          data-testid="admin-banner"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            data-testid={`admin-tab-${id}`}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border cursor-pointer ${
              tab === id ? 'bg-[#174D35] text-white border-[#174D35]' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'overview' && stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {[
            ['Farmers / Buyers', `${stats.total_farmers} / ${stats.total_buyers}`],
            ['Active / Suspended', `${stats.active_accounts} / ${stats.suspended_accounts}`],
            ['Pending Verifications', stats.pending_verification_requests],
            ['Active / Flagged Listings', `${stats.active_listings} / ${stats.reported_listings}`],
            ['Open Sell / Buy Requests', `${stats.active_sell_requests} / ${stats.active_buy_requests}`],
            ['Active Offers / Matches', `${stats.active_offers} / ${stats.successful_matches}`],
            ['Pending / Confirmed Deals', `${stats.pending_deals} / ${stats.confirmed_deals}`],
            ['Completed / Cancelled Deals', `${stats.completed_deals} / ${stats.cancelled_deals}`],
            ['Pending Disputes', stats.pending_disputes],
            ['Open Risk Events', stats.open_risk_events],
            ['Open Chat Reports', stats.open_reports],
            ['Notifications Sent / Pending', `${stats.notifications_sent} / ${stats.notifications_pending}`],
          ].map(([label, val]) => (
            <div key={String(label)} className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs">
              <div className="text-[11px] font-semibold text-slate-500">{label}</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">{String(val)}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-3">
          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search username or name..."
            className="w-full max-w-sm h-9 rounded-xl border border-slate-200 px-3 text-xs bg-white"
          />
          <div className="space-y-2">
            {users.map((u) => {
              const uid = String(u.user_id);
              const status = String(u.account_status || 'active');
              return (
                <div key={uid} data-testid={`admin-user-${u.username}`} className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">
                      {String(u.full_name)} (@{String(u.username)})
                    </div>
                    <div className="text-slate-500">
                      Status: <strong>{status}</strong> · Verification: <strong>{String(u.verification_status)}</strong> · Deals: {String(u.deals_count)} · Complaints: {String(u.complaints_count)}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {status !== 'suspended' ? (
                      <button
                        type="button"
                        data-testid={`suspend-user-${u.username}`}
                        onClick={() => {
                          void updateAdminUserStatus(uid, 'suspended', 'Administrative suspension review').then(() => {
                            setBanner({ type: 'success', text: `Suspended @${String(u.username)} and revoked active sessions.` });
                            void loadAll();
                          }).catch((e) => setBanner({ type: 'error', text: (e as Error).message }));
                        }}
                        className="px-3 py-1.5 rounded-xl bg-red-600 text-white font-bold cursor-pointer"
                      >
                        Suspend
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid={`reactivate-user-${u.username}`}
                        onClick={() => {
                          void updateAdminUserStatus(uid, 'active', 'Administrative reactivation').then(() => {
                            setBanner({ type: 'success', text: `Reactivated @${String(u.username)}.` });
                            void loadAll();
                          }).catch((e) => setBanner({ type: 'error', text: (e as Error).message }));
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer"
                      >
                        Reactivate
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'verifications' && (
        <div className="space-y-2.5">
          {verifications.length === 0 ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-xs text-slate-500">
              No verification requests submitted yet.
            </div>
          ) : (
            verifications.map((v) => {
              const vid = Number(v.verification_id);
              return (
                <div key={vid} data-testid={`admin-verif-${vid}`} className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900">
                      #{vid} · {String(v.business_or_farm_name)} ({String(v.requested_role)}) — @{String(v.username)}
                    </div>
                    <div className="text-slate-600">{String(v.district)} · {String(v.identity_summary)}</div>
                    <div className="text-slate-500">Status: <strong>{String(v.status)}</strong></div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      data-testid={`approve-verif-${vid}`}
                      onClick={() => {
                        void reviewAdminVerification(vid, 'verified', 'Manual administrative review approved').then(() => {
                          setBanner({ type: 'success', text: `Verification #${vid} approved.` });
                          void loadAll();
                        });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void reviewAdminVerification(vid, 'rejected', 'Insufficient trading details provided').then(() => {
                          setBanner({ type: 'success', text: `Verification #${vid} rejected.` });
                          void loadAll();
                        });
                      }}
                      className="px-3 py-1.5 rounded-xl border border-red-200 text-red-700 font-semibold cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'listings' && (
        <div className="space-y-2.5">
          {listings.map((l) => {
            const lid = Number(l.listing_id);
            return (
              <div key={lid} data-testid={`admin-listing-${lid}`} className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900">
                    #{lid} · {String(l.product_name || l.commodity)} ({String(l.available_qty_kg)} kg, reserved {String(l.reserved_qty_kg)} kg)
                  </div>
                  <div className="text-slate-500">
                    Listing: {String(l.status)} · Moderation: <strong>{String(l.moderation_status || 'approved')}</strong>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    data-testid={`hide-listing-${lid}`}
                    onClick={() => {
                      void moderateAdminListing(lid, 'hidden', 'Hidden for moderation review').then(() => {
                        setBanner({ type: 'success', text: `Listing #${lid} hidden from public discovery.` });
                        void loadAll();
                      });
                    }}
                    className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 font-bold cursor-pointer"
                  >
                    Hide
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void moderateAdminListing(lid, 'approved', 'Restored after moderation review').then(() => {
                        setBanner({ type: 'success', text: `Listing #${lid} restored.` });
                        void loadAll();
                      });
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer"
                  >
                    Approve
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'risk_disputes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3 text-xs">
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" /> Rule-Based Risk Queue ({riskEvents.length})
            </h2>
            {riskEvents.length === 0 ? (
              <p className="text-slate-500">No open risk indicators.</p>
            ) : (
              riskEvents.map((r) => (
                <div key={String(r.risk_id)} className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                  <div className="font-bold">{String(r.risk_type)} ({String(r.severity)})</div>
                  <div className="text-slate-600">{String(r.explanation)}</div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void reviewAdminRiskEvent(Number(r.risk_id), 'reviewed', 'Reviewed by moderator').then(() => void loadAll())}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer"
                    >
                      Mark Reviewed
                    </button>
                    <button
                      type="button"
                      onClick={() => void reviewAdminRiskEvent(Number(r.risk_id), 'dismissed', 'False positive dismissed').then(() => void loadAll())}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3 text-xs">
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <ClipboardList className="w-4 h-4 text-red-600" /> Dispute Resolution Queue ({disputes.length})
            </h2>
            {disputes.length === 0 ? (
              <p className="text-slate-500">No disputes filed.</p>
            ) : (
              disputes.map((d) => (
                <div key={String(d.dispute_id)} className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                  <div className="font-bold">
                    Dispute #{String(d.dispute_id)} · Deal #{String(d.deal_id)} ({String(d.commodity || '')})
                  </div>
                  <div className="text-slate-600">{String(d.reason_category)}: {String(d.description)}</div>
                  <div className="text-slate-500">Status: <strong>{String(d.status)}</strong></div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void resolveAdminDispute(Number(d.dispute_id), 'resolved', 'Resolved after reviewing deal history').then(() => void loadAll())}
                      className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveAdminDispute(Number(d.dispute_id), 'under_review', 'Investigating dispute evidence').then(() => void loadAll())}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 cursor-pointer"
                    >
                      Under Review
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'audit_health' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            {Object.entries(health).map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white border border-slate-200 p-3.5">
                <div className="text-[10px] uppercase font-bold text-slate-500">{k.replace(/_/g, ' ')}</div>
                <div className="text-sm font-bold text-emerald-900 mt-1">{String(v ?? 'N/A')}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2 text-xs">
            <h2 className="font-bold text-sm text-slate-900">Recent Immutable Audit Logs ({auditLogs.length})</h2>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {auditLogs.map((a) => (
                <div key={String(a.log_id)} className="py-2 flex justify-between gap-3">
                  <div>
                    <strong>{String(a.action_type)}</strong> on {String(a.resource_type)} #{String(a.resource_id)} ({String(a.previous_status)} → {String(a.new_status)})
                    <div className="text-[11px] text-slate-500">{String(a.reason)}</div>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">{String(a.created_at).slice(0, 19)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
