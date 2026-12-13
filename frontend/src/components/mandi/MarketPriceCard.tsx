import React from 'react';
import { ArrowDownRight, ArrowUpRight, Star } from 'lucide-react';
import { LiveBoardRecord } from '@/services/marketService';
import { formatINR } from '@/utils/formatters';
import { CropThumbnail } from './LiveMarketRow';

interface MarketPriceCardProps {
  record: LiveBoardRecord;
  isFavorite: boolean;
  onToggleFavorite: (e: React.MouseEvent) => void;
  onSelect: () => void;
}

export const MarketPriceCard: React.FC<MarketPriceCardProps> = ({
  record,
  isFavorite,
  onToggleFavorite,
  onSelect,
}) => {
  const delta = record.price_change;
  const pct = record.price_change_pct;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className="flex items-center justify-between gap-3 rounded-2xl border border-[#192C22]/8 bg-white/90 p-3 text-xs shadow-2xs transition-colors hover:bg-[#FFF8ED]"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <CropThumbnail commodity={record.commodity} sizeClass="h-10 w-10" />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-bold text-[#192C22]">{record.commodity}</span>
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={`Bookmark ${record.commodity}`}
              className="text-[#65756B]"
            >
              <Star className={`h-3 w-3 ${isFavorite ? 'fill-[#F4A340] text-[#F4A340]' : ''}`} />
            </button>
          </div>
          <p className="truncate text-[11px] font-medium text-[#174D35]">{record.market}</p>
          <p className="text-[10px] text-[#65756B]">{record.report_date}</p>
        </div>
      </div>

      <div className="shrink-0 text-right tabular-nums">
        <p className="text-sm font-bold text-[#174D35]">
          {formatINR(record.modal_price)} / q
        </p>
        {delta === null ? (
          <p className="text-[11px] text-[#65756B]">—</p>
        ) : delta > 0 ? (
          <p className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#247A4B]">
            <ArrowUpRight className="h-3 w-3" />+{formatINR(delta)} ({pct?.toFixed(2)}%)
          </p>
        ) : delta < 0 ? (
          <p className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#DC5B52]">
            <ArrowDownRight className="h-3 w-3" />-{formatINR(Math.abs(delta))} ({pct?.toFixed(2)}%)
          </p>
        ) : (
          <p className="text-[11px] text-[#65756B]">₹0 (0.00%)</p>
        )}
      </div>
    </div>
  );
};
