import React, { useEffect, useState } from 'react';
import { BadgeCheck, Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { fetchMyVerifications, submitVerificationRequest } from '@/services/adminService';

export const VerificationRequestCard: React.FC = () => {
  const { user, refreshSession } = useAuth();
  const [name, setName] = useState('');
  const [district, setDistrict] = useState(
    user?.active_role === 'buyer'
      ? user?.buyer_profile?.district || 'Davangere'
      : user?.farmer_profile?.district || 'Davangere'
  );
  const [summary, setSummary] = useState('');
  const [isAdult, setIsAdult] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    void fetchMyVerifications().then(setHistory).catch(() => {});
  }, []);

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSubmitting(true);
    try {
      await submitVerificationRequest({
        requested_role: user.active_role,
        business_or_farm_name: name,
        district,
        identity_summary: summary,
        contact_note: '',
        is_adult_confirmed: isAdult,
      });
      setMsg({
        type: 'success',
        text: 'Verification request submitted for Manual Administrative Review.',
      });
      setName('');
      setSummary('');
      await refreshSession();
      setHistory(await fetchMyVerifications());
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <BadgeCheck className="w-5 h-5 text-emerald-700" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Account Verification (Manual Administrative Review)</h2>
            <p className="text-xs text-slate-500">
              Current status: <strong className="uppercase">{user.verification_status}</strong> · No government ID numbers or bank credentials required.
            </p>
          </div>
        </div>
      </div>

      {msg && (
        <div
          data-testid="verification-msg"
          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
            msg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      {user.verification_status !== 'verified' && user.verification_status !== 'verification_requested' && (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Farm / Business Name *</label>
              <input
                type="text"
                required
                data-testid="verif-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Green Valley Produce"
                className="w-full h-9 rounded-xl border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">District *</label>
              <input
                type="text"
                required
                data-testid="verif-district-input"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Trading / Produce Summary *</label>
            <input
              type="text"
              required
              data-testid="verif-summary-input"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="e.g., Registered tomato & onion grower near APMC Davanagere"
              className="w-full h-9 rounded-xl border border-slate-200 px-3"
            />
          </div>

          <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              data-testid="verif-adult-checkbox"
              checked={isAdult}
              onChange={(e) => setIsAdult(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I confirm that I am an adult (18+) authorized to conduct agricultural marketplace trades and understand this is a manual administrative review (not automated KYC/OTP).
            </span>
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              data-testid="submit-verif-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#174D35] text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldAlert className="w-3.5 h-3.5" />}
              Request Verification
            </button>
          </div>
        </form>
      )}

      {history.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
          <div className="font-bold text-slate-700">Verification History</div>
          {history.map((h) => (
            <div key={String(h.verification_id)} className="rounded-xl bg-slate-50 px-3 py-2 flex justify-between gap-2">
              <span>#{String(h.verification_id)} · {String(h.business_or_farm_name)} ({String(h.requested_role)})</span>
              <strong className="uppercase text-emerald-900">{String(h.status)}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
