import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Clock,
  Flag,
  History,
  ImagePlus,
  Loader2,
  MessageSquare,
  RefreshCw,
  Repeat2,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { useLanguage } from '@/i18n/LanguageContext';
import {
  blockConversationPartner,
  ChatMessageRecord,
  ConversationSummary,
  fetchConversationDetail,
  fetchConversations,
  markConversationRead,
  NegotiationRecord,
  reportConversation,
  respondCounteroffer,
  sendChatMessage,
  unblockConversationPartner,
  uploadChatAttachment,
  withdrawCounteroffer,
} from '@/services/chatService';
import { CounterofferModal } from '@/components/marketplace/CounterofferModal';

interface FailedDraft {
  tempId: string;
  body: string;
  attachmentId?: string;
  idempotencyKey: string;
  error: string;
}

const formatInr = (val: number | null | undefined): string => {
  if (val === null || val === undefined) return 'Unknown';
  return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
};

const formatTime = (iso: string): string => {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
};

export const MessagesPage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { lastChatEvent, sendTypingIndicator, connectionStatus } = useNotifications();
  const myUserId = String(user?.user_id || '');

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [search, setSearch] = useState('');
  const [loadingList, setLoadingList] = useState(true);

  const [activeConvId, setActiveConvId] = useState<number | null>(() => {
    const stored = sessionStorage.getItem('agripulse_active_conv');
    return stored ? Number(stored) : null;
  });
  const [activeConv, setActiveConv] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [negotiations, setNegotiations] = useState<NegotiationRecord[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);

  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [failedDrafts, setFailedDrafts] = useState<FailedDraft[]>([]);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Attachment upload
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<{ attachment_id: string; url: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Modals / Drawers
  const [showCounterModal, setShowCounterModal] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Suspicious pricing or off-platform payment request');
  const [reportDetails, setReportDetails] = useState('');
  const [busyNegId, setBusyNegId] = useState<number | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef<number>(0);

  const loadConversations = useCallback(async () => {
    try {
      const items = await fetchConversations(search);
      setConversations(items);
      if (!activeConvId && items.length > 0 && window.innerWidth >= 768) {
        setActiveConvId(items[0].conversation_id);
      }
    } catch {
      // keep existing
    } finally {
      setLoadingList(false);
    }
  }, [search, activeConvId]);

  const loadDetail = useCallback(
    async (convId: number, markRead = true) => {
      setLoadingChat(true);
      try {
        const detail = await fetchConversationDetail(convId, undefined, 50);
        setActiveConv(detail.conversation);
        setMessages(detail.messages);
        setNegotiations(detail.negotiations);
        setHasMore(detail.has_more);
        if (markRead && detail.conversation.unread_count > 0) {
          await markConversationRead(convId).catch(() => {});
          setConversations((prev) =>
            prev.map((c) => (c.conversation_id === convId ? { ...c, unread_count: 0 } : c))
          );
        }
      } catch (err) {
        setActionBanner({ type: 'error', text: (err as Error).message });
      } finally {
        setLoadingChat(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (activeConvId) {
      sessionStorage.setItem('agripulse_active_conv', String(activeConvId));
      void loadDetail(activeConvId, true);
    } else {
      setActiveConv(null);
      setMessages([]);
      setNegotiations([]);
    }
  }, [activeConvId, loadDetail]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Real-time WebSocket event handler
  useEffect(() => {
    if (!lastChatEvent) return;
    const ev = lastChatEvent;

    if (ev.event === 'chat_typing' && ev.conversation_id === activeConvId && ev.user_id !== myUserId) {
      setPartnerTyping(Boolean(ev.is_typing));
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      if (ev.is_typing) {
        typingTimerRef.current = window.setTimeout(() => setPartnerTyping(false), 3500);
      }
      return;
    }

    if (ev.event === 'chat_delivered' && ev.conversation_id === activeConvId && ev.message_id) {
      setMessages((prev) =>
        prev.map((m) =>
          m.message_id === ev.message_id && m.delivery_status === 'sent'
            ? { ...m, delivery_status: 'delivered' }
            : m
        )
      );
      return;
    }

    if (ev.event === 'chat_read' && ev.conversation_id === activeConvId && ev.reader_user_id !== myUserId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.sender_user_id === myUserId ? { ...m, is_read: true, delivery_status: 'read' } : m
        )
      );
      return;
    }

    if (ev.event === 'chat_message' && ev.message) {
      const incoming = ev.message as unknown as ChatMessageRecord;
      if (ev.conversation_id === activeConvId) {
        setMessages((prev) =>
          prev.some((m) => m.message_id === incoming.message_id) ? prev : [...prev, incoming]
        );
        setPartnerTyping(false);
        if (incoming.sender_user_id !== myUserId) {
          void markConversationRead(activeConvId).catch(() => {});
        }
      }
      void loadConversations();
      return;
    }

    if (ev.event === 'negotiation_update') {
      if (ev.conversation_id === activeConvId && activeConvId) {
        void loadDetail(activeConvId, true);
      }
      void loadConversations();
    }
  }, [lastChatEvent, activeConvId, myUserId, loadConversations, loadDetail]);

  const handleLoadOlder = async () => {
    if (!activeConvId || messages.length === 0) return;
    const oldestId = messages[0].message_id;
    try {
      const older = await fetchConversationDetail(activeConvId, oldestId, 40);
      setMessages((prev) => [...older.messages, ...prev]);
      setHasMore(older.has_more);
    } catch {
      // ignore
    }
  };

  const handleComposerChange = (val: string) => {
    setComposerText(val);
    if (!activeConvId) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current > 1500) {
      lastTypingSentRef.current = now;
      sendTypingIndicator(activeConvId, val.trim().length > 0);
    }
  };

  const handleSend = async (e?: React.FormEvent, retryDraft?: FailedDraft) => {
    e?.preventDefault();
    if (!activeConvId || !activeConv) return;
    const text = retryDraft ? retryDraft.body : composerText.trim();
    const attId = retryDraft ? retryDraft.attachmentId : pendingAttachment?.attachment_id;
    const idem = retryDraft ? retryDraft.idempotencyKey : `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (!text && !attId) return;

    if (!retryDraft) {
      setComposerText('');
      setPendingAttachment(null);
      sendTypingIndicator(activeConvId, false);
    } else {
      setFailedDrafts((prev) => prev.filter((d) => d.tempId !== retryDraft.tempId));
    }

    setSending(true);
    try {
      const res = await sendChatMessage(activeConvId, {
        body: text,
        message_type: attId && !text ? 'image' : 'text',
        attachment_id: attId ?? null,
        idempotency_key: idem,
      });
      setMessages((prev) =>
        prev.some((m) => m.message_id === res.message.message_id) ? prev : [...prev, res.message]
      );
      void loadConversations();
    } catch (err) {
      setFailedDrafts((prev) => [
        ...prev,
        {
          tempId: `fail_${Date.now()}`,
          body: text,
          attachmentId: attId,
          idempotencyKey: idem,
          error: (err as Error).message,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeConvId) return;
    setActionBanner(null);
    setUploadPct(5);
    try {
      const uploaded = await uploadChatAttachment(activeConvId, file, (pct) => setUploadPct(pct));
      setPendingAttachment({ attachment_id: uploaded.attachment_id, url: uploaded.url });
    } catch (err) {
      setActionBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setUploadPct(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRespondNegotiation = async (neg: NegotiationRecord, action: 'accept' | 'decline') => {
    setBusyNegId(neg.negotiation_id);
    setActionBanner(null);
    try {
      await respondCounteroffer(neg.negotiation_id, action, neg.version);
      setActionBanner({
        type: 'success',
        text:
          action === 'accept'
            ? 'Counteroffer terms provisionally accepted and synced with Live Offers. Final deal confirmation happens in Phase 9.'
            : 'Counteroffer declined.',
      });
      if (activeConvId) await loadDetail(activeConvId, true);
      await loadConversations();
    } catch (err) {
      setActionBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setBusyNegId(null);
    }
  };

  const handleWithdrawNegotiation = async (neg: NegotiationRecord) => {
    setBusyNegId(neg.negotiation_id);
    setActionBanner(null);
    try {
      await withdrawCounteroffer(neg.negotiation_id);
      setActionBanner({ type: 'success', text: 'Counteroffer withdrawn.' });
      if (activeConvId) await loadDetail(activeConvId, true);
    } catch (err) {
      setActionBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setBusyNegId(null);
    }
  };

  const handleToggleBlock = async () => {
    if (!activeConv) return;
    setActionBanner(null);
    try {
      if (activeConv.blocked_by_me) {
        await unblockConversationPartner(activeConv.conversation_id);
        setActionBanner({ type: 'success', text: 'Partner unblocked.' });
      } else {
        await blockConversationPartner(activeConv.conversation_id, 'Blocked via Messages');
        setActionBanner({ type: 'success', text: 'Partner blocked. New messages and counteroffers are disabled.' });
      }
      await loadDetail(activeConv.conversation_id, false);
      await loadConversations();
    } catch (err) {
      setActionBanner({ type: 'error', text: (err as Error).message });
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv) return;
    try {
      await reportConversation(activeConv.conversation_id, {
        reason: reportReason,
        details: reportDetails,
      });
      setShowReportModal(false);
      setReportDetails('');
      setActionBanner({ type: 'success', text: 'Conversation reported for safety review.' });
    } catch (err) {
      setActionBanner({ type: 'error', text: (err as Error).message });
    }
  };

  const ctx = activeConv?.context;
  const requestUnavailable =
    ctx?.request_status && ['cancelled', 'expired', 'closed'].includes(ctx.request_status);

  return (
    <div className="max-w-6xl mx-auto">
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[620px] max-h-[82vh]">
        {/* Left Sidebar: Conversation List */}
        <aside
          className={`md:col-span-4 border-r border-slate-200 flex flex-col bg-[#FAFDFB] ${
            activeConvId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-4 border-b border-slate-200 space-y-3 bg-white">
            <div className="flex items-center justify-between">
              <h1 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-700" />
                {t('msg.title') || 'Messages'}
              </h1>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                {connectionStatus === 'connected' ? 'Live' : connectionStatus}
              </span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search partner or crop..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loadingList ? (
              <div className="p-6 text-center text-xs text-slate-500">Loading conversations...</div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-700">No private conversations yet</p>
                <p className="text-[11px] text-slate-500">
                  Start a conversation from Incoming Requests or Live Offers using the Message or Negotiate button.
                </p>
              </div>
            ) : (
              conversations.map((c) => {
                const selected = c.conversation_id === activeConvId;
                return (
                  <button
                    key={c.conversation_id}
                    type="button"
                    data-testid={`conv-item-${c.conversation_id}`}
                    onClick={() => setActiveConvId(c.conversation_id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                      selected ? 'bg-emerald-50 border-l-4 border-emerald-700' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs text-slate-900 truncate">
                          {c.partner.display_name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] font-semibold text-slate-600 capitalize">
                          {c.partner.category}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-emerald-800 truncate">
                        {c.commodity} {c.request_id ? `· Req #${c.request_id}` : ''}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {c.last_message_preview || 'No messages yet'}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <div className="text-[10px] text-slate-400">{formatTime(c.last_message_at)}</div>
                      {c.unread_count > 0 && (
                        <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-emerald-700 text-white text-[10px] font-bold">
                          {c.unread_count}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Panel: Active Chat & Negotiation Workspace */}
        <section
          className={`md:col-span-8 flex flex-col bg-white min-w-0 ${
            activeConvId ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <MessageSquare className="w-10 h-10 text-emerald-200" />
              <h2 className="text-sm font-bold text-slate-800">Select a conversation</h2>
              <p className="text-xs text-slate-500 max-w-sm">
                Exchange messages, share produce photos, and negotiate structured counteroffers with real-time financial previews.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveConvId(null)}
                    aria-label="Back to conversations"
                    className="md:hidden p-1.5 rounded-lg bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900 truncate">
                        {activeConv.partner.display_name}
                      </h2>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold capitalize">
                        {activeConv.partner.category}
                      </span>
                      {activeConv.partner.verification_status === 'verified' ? (
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      ) : (
                        <span className="text-[10px] text-amber-700 font-semibold">Unverified</span>
                      )}
                      {activeConv.partner.is_online && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {partnerTyping ? (
                        <span className="text-emerald-700 font-semibold">{t('msg.typing') || 'Typing...'}</span>
                      ) : (
                        activeConv.partner.approx_location || 'Karnataka Marketplace'
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="open-counteroffer-btn"
                    disabled={Boolean(requestUnavailable || activeConv.is_blocked)}
                    onClick={() => setShowCounterModal(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    <Repeat2 className="w-3.5 h-3.5" /> {t('msg.counteroffer') || 'Counteroffer'}
                  </button>
                  <button
                    type="button"
                    data-testid="toggle-history-btn"
                    onClick={() => setShowHistoryDrawer((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" /> ({negotiations.length})
                  </button>
                  <button
                    type="button"
                    data-testid="block-user-btn"
                    onClick={() => void handleToggleBlock()}
                    title={activeConv.blocked_by_me ? 'Unblock User' : t('msg.blockUser') || 'Block User'}
                    className="p-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <Ban className={`w-3.5 h-3.5 ${activeConv.blocked_by_me ? 'text-red-600' : ''}`} />
                  </button>
                  <button
                    type="button"
                    data-testid="report-conv-btn"
                    onClick={() => setShowReportModal(true)}
                    title={t('msg.reportConversation') || 'Report Conversation'}
                    className="p-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Compact Marketplace Context Card */}
              {ctx && (
                <div className="px-4 py-2.5 bg-emerald-50/60 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {ctx.listing_photo && (
                      <img
                        src={ctx.listing_photo}
                        alt={ctx.commodity}
                        className="w-9 h-9 rounded-lg object-cover border border-emerald-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">
                        {ctx.commodity}
                        {ctx.variety ? ` (${ctx.variety})` : ''} · {ctx.requested_qty_kg} kg
                        {ctx.expected_price_per_kg_inr ? ` · Target ₹${ctx.expected_price_per_kg_inr}/kg` : ''}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {ctx.location_label || 'Karnataka'}
                        {ctx.request_expires_at ? ` · Expires ${ctx.request_expires_at}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {ctx.current_offer && (
                      <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-bold text-emerald-900">
                        Offer v{ctx.current_offer.version}: ₹{ctx.current_offer.price_per_kg_inr}/kg (
                        {ctx.current_offer.status.replace('_', ' ')})
                      </span>
                    )}
                    {requestUnavailable && (
                      <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold uppercase">
                        Request {ctx.request_status}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Safety Notice */}
              <div className="px-4 py-1.5 bg-amber-50/70 border-b border-amber-100 text-[11px] text-amber-900 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>
                  Keep negotiations inside AgriPulse AI. Never share personal bank/UPI PINs or pay unverified parties outside agreed workflows.
                </span>
              </div>

              {actionBanner && (
                <div
                  data-testid="chat-action-banner"
                  className={`mx-4 mt-2 rounded-xl border px-3 py-2 text-xs font-semibold flex items-center justify-between ${
                    actionBanner.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  <span>{actionBanner.text}</span>
                  <button type="button" onClick={() => setActionBanner(null)} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Negotiation History Drawer */}
              {showHistoryDrawer && (
                <div className="mx-4 mt-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2 max-h-48 overflow-y-auto text-xs">
                  <div className="flex items-center justify-between font-bold text-slate-800">
                    <span>Negotiation History ({negotiations.length})</span>
                    <button type="button" onClick={() => setShowHistoryDrawer(false)} className="cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {negotiations.map((n) => (
                    <div key={n.negotiation_id} className="rounded-xl bg-white border border-slate-200 p-2.5 flex justify-between gap-2">
                      <div>
                        <span className="font-bold">#{n.negotiation_id}</span> · {n.proposed_qty_kg} kg @ ₹
                        {n.proposed_price_per_kg_inr}/kg ({n.transport_payer} transport)
                        <div className="text-[10px] text-slate-500">
                          Farmer Net: {formatInr(n.estimated_farmer_net_inr)} · Buyer Total: {formatInr(n.estimated_buyer_total_inr)}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 h-fit rounded-full bg-slate-100 text-[10px] font-bold uppercase">
                        {n.status.replace('_', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAF9]">
                {hasMore && (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => void handleLoadOlder()}
                      className="px-3 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-600 cursor-pointer"
                    >
                      Load older messages
                    </button>
                  </div>
                )}

                {loadingChat ? (
                  <div className="text-center py-8 text-xs text-slate-500">Loading messages...</div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.sender_user_id === myUserId;

                    if (m.message_type === 'system') {
                      return (
                        <div key={m.message_id} className="flex justify-center">
                          <span className="px-3 py-1 rounded-full bg-slate-200/70 text-[11px] font-semibold text-slate-700 text-center">
                            {m.body}
                          </span>
                        </div>
                      );
                    }

                    if (m.message_type === 'counteroffer' && m.negotiation) {
                      const neg = m.negotiation;
                      const isRecipient = neg.recipient_user_id === myUserId;
                      const isProposer = neg.proposer_user_id === myUserId;
                      const isPending = neg.status === 'pending' && !requestUnavailable;

                      return (
                        <div
                          key={m.message_id}
                          data-testid={`neg-card-${neg.negotiation_id}`}
                          className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div className="w-full max-w-md rounded-2xl bg-white border border-emerald-200 shadow-sm p-4 space-y-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 font-bold text-emerald-900">
                                <Repeat2 className="w-3.5 h-3.5" /> Counteroffer #{neg.negotiation_id} (v{neg.version})
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold uppercase text-slate-700">
                                {neg.status.replace('_', ' ')}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 bg-slate-50 rounded-xl p-2.5">
                              <div>
                                <span className="text-[10px] text-slate-500 block">Offered Price</span>
                                <strong className="text-sm text-slate-900">₹{neg.proposed_price_per_kg_inr}/kg</strong>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-500 block">Quantity</span>
                                <strong className="text-sm text-slate-900">{neg.proposed_qty_kg} kg</strong>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-500 block">Est. Farmer Net</span>
                                <strong className="text-emerald-800">{formatInr(neg.estimated_farmer_net_inr)}</strong>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-500 block">Est. Buyer Total</span>
                                <strong className="text-slate-900">{formatInr(neg.estimated_buyer_total_inr)}</strong>
                              </div>
                            </div>

                            <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                              <span>Gross: {formatInr(neg.gross_value_inr)}</span>
                              <span className="capitalize">Transport: {neg.transport_payer} ({neg.transport_cost_state})</span>
                              {neg.proposed_date && <span>Date: {neg.proposed_date}</span>}
                            </div>

                            {neg.has_unknown_costs && (
                              <div className="flex items-center gap-1 text-[11px] text-amber-800 font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>{t('msg.unknownExpenses') || 'Contains unknown expenses'}</span>
                              </div>
                            )}

                            {neg.explanation && (
                              <p className="text-[11px] text-slate-600 italic">"{neg.explanation}"</p>
                            )}

                            {isPending && (
                              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                                {isRecipient && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyNegId === neg.negotiation_id}
                                      data-testid={`decline-neg-btn-${neg.negotiation_id}`}
                                      onClick={() => void handleRespondNegotiation(neg, 'decline')}
                                      className="px-3 py-1.5 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                    >
                                      {t('msg.decline') || 'Decline'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyNegId === neg.negotiation_id}
                                      onClick={() => setShowCounterModal(true)}
                                      className="px-3 py-1.5 rounded-xl border border-emerald-200 font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                                    >
                                      Counter
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyNegId === neg.negotiation_id}
                                      data-testid={`accept-neg-btn-${neg.negotiation_id}`}
                                      onClick={() => void handleRespondNegotiation(neg, 'accept')}
                                      className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                                    >
                                      {t('msg.acceptTerms') || 'Accept Terms'}
                                    </button>
                                  </>
                                )}
                                {isProposer && (
                                  <button
                                    type="button"
                                    disabled={busyNegId === neg.negotiation_id}
                                    data-testid={`withdraw-neg-btn-${neg.negotiation_id}`}
                                    onClick={() => void handleWithdrawNegotiation(neg)}
                                    className="px-3 py-1.5 rounded-xl border border-red-200 font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                                  >
                                    {t('msg.withdraw') || 'Withdraw'}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={m.message_id}
                        data-testid={`chat-msg-${m.message_id}`}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1.5 shadow-xs ${
                            isMine
                              ? 'bg-[#174D35] text-white rounded-br-xs'
                              : 'bg-white border border-slate-200 text-slate-900 rounded-bl-xs'
                          }`}
                        >
                          {m.attachment_url && (
                            <a href={m.attachment_url} target="_blank" rel="noreferrer" className="block">
                              <img
                                src={m.attachment_url}
                                alt="Produce attachment"
                                className="max-h-52 rounded-xl object-cover border border-white/20"
                              />
                            </a>
                          )}
                          {m.body && <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>}
                          <div
                            className={`flex items-center justify-end gap-1 text-[10px] ${
                              isMine ? 'text-emerald-100/80' : 'text-slate-400'
                            }`}
                          >
                            <span>{formatTime(m.created_at)}</span>
                            {isMine && (
                              <span title={m.delivery_status}>
                                {m.is_read || m.delivery_status === 'read' ? (
                                  <CheckCheck className="w-3 h-3 text-emerald-300" />
                                ) : m.delivery_status === 'delivered' ? (
                                  <CheckCheck className="w-3 h-3" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {failedDrafts.map((fd) => (
                  <div key={fd.tempId} className="flex justify-end">
                    <div className="rounded-2xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 flex items-center gap-2">
                      <span>Failed: {fd.body || 'Photo'}</span>
                      <button
                        type="button"
                        onClick={() => void handleSend(undefined, fd)}
                        className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Retry
                      </button>
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>

              {/* Sticky Composer */}
              {activeConv.is_blocked ? (
                <div className="p-3 bg-slate-100 border-t border-slate-200 text-center text-xs font-semibold text-slate-600">
                  Messaging is disabled because this conversation is blocked.
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleSend(e)}
                  className="p-3 border-t border-slate-200 bg-white space-y-2"
                >
                  {pendingAttachment && (
                    <div className="flex items-center gap-2 bg-slate-50 rounded-xl p-2 border border-slate-200">
                      <img
                        src={pendingAttachment.url}
                        alt="Pending upload"
                        className="w-10 h-10 rounded-lg object-cover"
                      />
                      <span className="text-xs font-semibold text-slate-700 flex-1">Produce photo ready to send</span>
                      <button
                        type="button"
                        onClick={() => setPendingAttachment(null)}
                        className="text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {uploadPct !== null && (
                    <div className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1.5">
                      <Clock className="w-3 h-3 animate-spin" /> Uploading & stripping EXIF metadata ({uploadPct}%)...
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleFileChange(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach produce photo"
                      className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
                    >
                      <ImagePlus className="w-4 h-4" />
                    </button>
                    <input
                      type="text"
                      data-testid="chat-composer-input"
                      value={composerText}
                      onChange={(e) => handleComposerChange(e.target.value)}
                      placeholder="Write a message..."
                      className="flex-1 h-10 rounded-xl border border-slate-200 px-3.5 text-sm focus:outline-none focus:border-emerald-600 min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={sending || (!composerText.trim() && !pendingAttachment)}
                      data-testid="chat-send-btn"
                      className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl bg-[#174D35] hover:bg-[#103D29] text-white text-xs font-bold cursor-pointer disabled:opacity-40 shrink-0"
                    >
                      {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      <span className="hidden sm:inline">{t('msg.sendMessage') || 'Send'}</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </section>
      </div>

      {showCounterModal && activeConv && (
        <CounterofferModal
          conversation={activeConv}
          onClose={() => setShowCounterModal(false)}
          onSubmitted={() => {
            if (activeConvId) void loadDetail(activeConvId, true);
            void loadConversations();
          }}
        />
      )}

      {showReportModal && activeConv && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSubmitReport(e)}
            className="w-full max-w-md rounded-3xl bg-white p-5 space-y-3 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Report Conversation</h3>
              <button type="button" onClick={() => setShowReportModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full h-9 rounded-xl border border-slate-200 px-3 bg-white"
              >
                <option value="Suspicious pricing or off-platform payment request">
                  Suspicious pricing or off-platform payment request
                </option>
                <option value="Abusive or harassing messages">Abusive or harassing messages</option>
                <option value="Misleading produce quality">Misleading produce quality</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Details</label>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-2.5"
                placeholder="Optional context..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-red-600 text-white font-bold cursor-pointer"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
