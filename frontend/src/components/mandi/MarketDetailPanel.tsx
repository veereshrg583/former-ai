import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Calendar, MapPin, TrendingUp, X } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchLiveMarketHistory,
  LiveBoardRecord,
  LiveHistoryPoint,
} from '@/services/marketService';
import { formatINR } from '@/utils/formatters';
import { CropThumbnail } from './LiveMarketRow';

interface MarketDetailPanelProps {
  record: LiveBoardRecord | null;
  onClose: () => void;
}

export const MarketDetailPanel: React.FC<MarketDetailPanelProps> = ({
  record,
  onClose,
}) => {
  const [history, setHistory] = useState<LiveHistoryPoint[]>([]);

  useEffect(() => {
    if (!record) return;
    const controller = new AbortController();
    void fetchLiveMarketHistory(
      {
        commodity: record.commodity,
        market: record.market,
        variety: record.variety,
        grade: record.grade,
        state: record.state,
      },
      controller.signal
    ).then((rows) => {
      if (!controller.signal.aborted) setHistory(rows);
    });
    return () => controller.abort();
  }, [record]);

  if (!record) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${record.commodity} in ${record.market} details`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#192C22]/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-[24px] border border-white/60 bg-[#FFF8ED] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <CropThumbnail commodity={record.commodity} sizeClass="h-12 w-12" />
            <div>
              <h3 className="text-base font-bold text-[#192C22]">
                {record.commodity} — {record.variety} ({record.grade})
              </h3>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#174D35]">
                <MapPin className="h-3.5 w-3.5" />
                {record.market}
                {record.district ? `, ${record.district}` : ''} ({record.state})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail panel"
            className="rounded-full bg-white p-1.5 text-[#65756B] hover:text-[#192C22]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
          <div className="rounded-2xl bg-white p-3">
            <p className="text-[#65756B]">Minimum Price</p>
            <p className="mt-1 text-base font-bold text-[#192C22] tabular-nums">
              {record.min_price !== null ? `${formatINR(record.min_price)} / q` : '—'}
            </p>
          </div>
          <div className="rounded-2xl border border-[#C6E6D0] bg-[#EEF7F1] p-3">
            <p className="text-[#174D35]">Modal Price</p>
            <p className="mt-1 text-base font-bold text-[#174D35] tabular-nums">
              {formatINR(record.modal_price)} / q
            </p>
          </div>
          <div className="rounded-2xl bg-white p-3">
            <p className="text-[#65756B]">Maximum Price</p>
            <p className="mt-1 text-base font-bold text-[#192C22] tabular-nums">
              {record.max_price !== null ? `${formatINR(record.max_price)} / q` : '—'}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs text-[#65756B]">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-[#B87520]" />
            Report Date: <strong className="text-[#192C22]">{record.report_date}</strong>
          </span>
          <span>Source: {record.source}</span>
        </div>

        <div className="mt-4 rounded-2xl bg-white p-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#192C22]">
            <TrendingUp className="h-4 w-4 text-[#247A4B]" />
            Historical Snapshot Trend
          </div>
          {history.length >= 2 ? (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(25,44,34,0.08)" />
                  <XAxis dataKey="report_date" tick={{ fontSize: 10, fill: '#65756B' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#65756B' }} width={52} />
                  <Tooltip formatter={(v: unknown) => [`${formatINR(Number(v))} / q`, 'Modal Price']} />
                  <Line type="monotone" dataKey="modal_price" stroke="#174D35" strokeWidth={2.2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-6 text-center text-xs text-[#65756B]">
              Sufficient multi-day historical snapshots are not yet stored for this variety/grade.
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
};
