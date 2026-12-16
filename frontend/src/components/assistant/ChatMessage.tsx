import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Copy, Navigation, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { SourceCitation } from '@/components/assistant/SourceCitation';
import { AssistantAvatar } from '@/components/brand/AssistantAvatar';
import { ChatMessageItem } from '@/context/AssistantContext';
import { useLanguage } from '@/i18n/LanguageContext';

interface ChatMessageProps {
  message: ChatMessageItem;
  isLastAssistant: boolean;
  onRetry?: () => void;
  isSpeaking?: boolean;
  onSpeak?: (text: string, id: string) => void;
  onStopSpeaking?: () => void;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      const inner = part.slice(2, -2);
      const isPrice = inner.includes('₹');
      return (
        <strong
          key={idx}
          className={
            isPrice
              ? 'rounded bg-[#FFF8ED] px-1 font-bold text-[#174D35] tabular-nums'
              : 'font-semibold text-[#192C22]'
          }
        >
          {inner}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-[#192C22]/8 px-1 py-0.5 text-[11px] font-medium text-[#174D35]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderFormattedBody(content: string): React.ReactNode {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Simple Markdown table support
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      lines[i + 1].includes('---')
    ) {
      const headerCells = line
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      const bodyRows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(
          lines[i]
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean)
        );
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-xl border border-[#192C22]/10">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead className="bg-[#F5F8F5] font-semibold text-[#192C22]">
              <tr>
                {headerCells.map((h, hi) => (
                  <th key={hi} className="px-2.5 py-1.5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#192C22]/8 bg-white/80">
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 tabular-nums">
                      {renderInlineFormatting(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      blocks.push(
        <div key={`li-${i}`} className="flex items-start gap-1.5 pl-1">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#247A4B]" />
          <span>{renderInlineFormatting(line.trim().slice(2))}</span>
        </div>
      );
      i++;
      continue;
    }

    if (line.trim() === '') {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
      i++;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInlineFormatting(line)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1 text-xs text-[#192C22]">{blocks}</div>;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  isLastAssistant,
  onRetry,
  isSpeaking = false,
  onSpeak,
  onStopSpeaking,
}) => {
  const prefersReduced = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const { t } = useLanguage();

  const isUser = message.role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (isUser) {
    return (
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex justify-end"
      >
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-gradient-to-br from-[#174D35] to-[#103D29] px-3.5 py-2.5 text-xs leading-relaxed text-white shadow-sm">
          {message.content}
        </div>
      </motion.div>
    );
  }

  if (!message.content) return null;

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-start gap-2.5"
    >
      <AssistantAvatar size={28} className="mt-0.5" />
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-white/80 bg-white/85 px-3.5 py-3 shadow-xs backdrop-blur-md">
        {message.dataBadge && (
          <div className="mb-1.5 inline-flex items-center rounded-full bg-[#FFF8ED] px-2 py-0.5 text-[10px] font-semibold text-[#B87520]">
            {message.dataBadge}
          </div>
        )}

        {message.actionsExecuted && message.actionsExecuted.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1">
            {message.actionsExecuted.map((act, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-full bg-[#EEF7F1] px-2 py-0.5 text-[10px] font-semibold text-[#174D35]"
              >
                <Navigation className="h-2.5 w-2.5" />
                {act}
              </span>
            ))}
          </div>
        )}

        {renderFormattedBody(message.content)}

        {message.cards && message.cards.length > 0 && (
          <div className="mt-2 space-y-2">
            {message.cards.map((card, cIdx) => {
              if (card.card_type === 'request_draft' && card.data) {
                const d = card.data as Record<string, unknown>;
                const targetPage = String(d.target_page || 'sell-produce');
                return (
                  <div
                    key={cIdx}
                    data-testid="ai-request-draft-card"
                    className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] space-y-1.5"
                  >
                    <div className="font-bold text-emerald-900">
                      Draft {String(d.request_type || '').toUpperCase()} Request: {String(d.commodity || '')}
                    </div>
                    <div className="text-slate-700">
                      Qty: {String(d.quantity ?? '?')} {String(d.unit || 'kg')}
                      {d.expected_price_per_kg_inr ? ` · ₹${String(d.expected_price_per_kg_inr)}/kg` : ''}
                      {d.district ? ` · ${String(d.district)}` : ''}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        sessionStorage.setItem('agripulse_ai_request_draft', JSON.stringify(d));
                        window.location.hash = targetPage;
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#174D35] text-white font-bold text-[10px] cursor-pointer"
                    >
                      Review &amp; Prefill Form →
                    </button>
                  </div>
                );
              }
              if (card.card_type === 'offers' && card.items) {
                return (
                  <div key={cIdx} data-testid="ai-offers-card" className="space-y-1.5">
                    {card.items.slice(0, 3).map((o, oIdx) => (
                      <div
                        key={oIdx}
                        className="rounded-xl border border-slate-200 bg-[#FAFDFB] p-2 text-[11px] flex justify-between gap-2"
                      >
                        <div>
                          <span className="font-bold text-slate-900">
                            #{String(o.rank ?? oIdx + 1)} {String(o.bidder_display_name || '')}
                          </span>
                          <div className="text-slate-500">
                            {String(o.offered_qty_kg)} kg @ ₹{String(o.price_per_kg_inr)}/kg
                          </div>
                        </div>
                        <div className="text-right font-bold text-emerald-800">
                          {card.role === 'farmer'
                            ? o.estimated_farmer_net_inr !== null
                              ? `₹${Number(o.estimated_farmer_net_inr).toLocaleString('en-IN')}`
                              : 'Unknown Cost'
                            : o.estimated_buyer_total_inr !== null
                            ? `₹${Number(o.estimated_buyer_total_inr).toLocaleString('en-IN')}`
                            : 'Unknown Cost'}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              }
              if (card.card_type === 'listings' && card.items) {
                return (
                  <div key={cIdx} data-testid="ai-listings-card" className="space-y-1.5">
                    {card.items.slice(0, 3).map((l, lIdx) => (
                      <div
                        key={lIdx}
                        className="rounded-xl border border-slate-200 bg-[#FAFDFB] p-2 text-[11px] flex justify-between gap-2"
                      >
                        <span className="font-semibold text-slate-900">{String(l.product_name || l.commodity)}</span>
                        <span className="font-bold text-emerald-800">
                          {String(l.unallocated_qty_kg)} kg @ ₹{String(l.price_per_kg_inr)}/kg
                        </span>
                      </div>
                    ))}
                  </div>
                );
              }
              if (card.card_type === 'deals' && card.items) {
                return (
                  <div key={cIdx} data-testid="ai-deals-card" className="space-y-1.5">
                    {card.items.slice(0, 3).map((d, dIdx) => (
                      <div
                        key={dIdx}
                        className="rounded-xl border border-slate-200 bg-[#FAFDFB] p-2 text-[11px] flex justify-between gap-2"
                      >
                        <span className="font-semibold text-slate-900">
                          Deal #{String(d.deal_id)} · {String(d.commodity)} ({String(d.agreed_qty_kg)} kg)
                        </span>
                        <span className="uppercase font-bold text-emerald-800">{String(d.status).replace(/_/g, ' ')}</span>
                      </div>
                    ))}
                  </div>
                );
              }
              return null;
            })}
          </div>
        )}

        {message.citations && <SourceCitation citations={message.citations} />}

        <div className="mt-2.5 flex items-center justify-between border-t border-[#192C22]/6 pt-2 text-[10px] text-[#65756B]">
          <span>{message.createdAt}</span>
          <div className="flex items-center gap-1.5">
            {onSpeak && (
              <button
                type="button"
                onClick={() => (isSpeaking ? onStopSpeaking?.() : onSpeak(message.content, message.id))}
                aria-label={isSpeaking ? t('chat.stopSpeaking') : t('chat.readAloud')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 ${
                  isSpeaking
                    ? 'bg-[#EEF7F1] font-semibold text-[#174D35]'
                    : 'hover:bg-[#F5F8F5] hover:text-[#192C22]'
                }`}
              >
                {isSpeaking ? (
                  <>
                    <VolumeX className="h-3 w-3 text-[#DC5B52]" />
                    <span>{t('chat.stopSpeaking')}</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3 w-3" />
                    <span>{t('chat.readAloud')}</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              aria-label={t('chat.copy')}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 hover:bg-[#F5F8F5] hover:text-[#192C22]"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-[#247A4B]" />
                  <span>{t('chat.copied')}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>{t('chat.copy')}</span>
                </>
              )}
            </button>
            {isLastAssistant && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                aria-label={t('chat.retry')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 hover:bg-[#F5F8F5] hover:text-[#192C22]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t('chat.retry')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};
