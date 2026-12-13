import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, Sprout, Star } from 'lucide-react';
import tomatoHeroImg from '@/assets/tomato-hero.jpg';
import onionHeroImg from '@/assets/onion-hero.jpg';
import { FlashDirection } from '@/hooks/usePriceChange';
import { LiveBoardRecord } from '@/services/marketService';
import { formatINR } from '@/utils/formatters';

export const CropThumbnail: React.FC<{ commodity: string; sizeClass?: string }> = ({
  commodity,
  sizeClass = 'h-8 w-8',
}) => {
  const low = commodity.toLowerCase();
  if (low.includes('tomato')) {
    return (
      <img
        src={tomatoHeroImg}
        alt={commodity}
        className={`${sizeClass} rounded-full object-cover ring-1 ring-[#192C22]/10`}
      />
    );
  }
  if (low.includes('onion')) {
    return (
      <img
        src={onionHeroImg}
        alt={commodity}
        className={`${sizeClass} rounded-full object-cover ring-1 ring-[#192C22]/10`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-[#EEF7F1] text-[#174D35] ring-1 ring-[#C6E6D0]`}
    >
      <Sprout className="h-4 w-4" />
    </div>
  );
};

interface LiveMarketRowProps {
  record: LiveBoardRecord;
  isFavorite: boolean;
  flash?: FlashDirection;
  compact?: boolean;
  onToggleFavorite: (e: React.MouseEvent) => void;
  onSelect: () => void;
}

export const LiveMarketRow: React.FC<LiveMarketRowProps> = ({
  record,
  isFavorite,
  flash,
  compact = false,
  onToggleFavorite,
  onSelect,
}) => {
  const delta = record.price_change;
  const pct = record.price_change_pct;

  const flashClass =
    flash === 'up'
      ? 'bg-[#EEF7F1]'
      : flash === 'down'
        ? 'bg-[#FEF1F0]'
        : 'hover:bg-[#FFF8ED]/60';

  return (
    <tr
      onClick={onSelect}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`cursor-pointer transition-colors duration-300 focus:bg-[#FFF8ED] focus:outline-none ${flashClass}`}
    >
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={isFavorite ? `Remove ${record.commodity} from favorites` : `Bookmark ${record.commodity}`}
            className="text-[#65756B] hover:text-[#F4A340]"
          >
            <Star
              className={`h-3.5 w-3.5 ${isFavorite ? 'fill-[#F4A340] text-[#F4A340]' : ''}`}
            />
          </button>
          <CropThumbnail commodity={record.commodity} />
        </div>
      </td>
      <td className="px-3 py-2.5 font-bold text-[#192C22]">{record.commodity}</td>
      <td className="px-3 py-2.5 font-semibold text-[#174D35]">{record.market}</td>
      {!compact && <td className="px-3 py-2.5 text-[#65756B]">{record.district || '—'}</td>}
      {!compact && <td className="px-3 py-2.5 text-[#65756B]">{record.variety}</td>}
      {!compact && (
        <td className="px-3 py-2.5 tabular-nums text-[#65756B]">
          {record.min_price !== null ? `${formatINR(record.min_price)} / q` : '—'}
        </td>
      )}
      {!compact && (
        <td className="px-3 py-2.5 tabular-nums text-[#65756B]">
          {record.max_price !== null ? `${formatINR(record.max_price)} / q` : '—'}
        </td>
      )}
      <td className="px-3 py-2.5">
        <span className="inline-flex rounded-lg bg-[#EEF7F1] px-2.5 py-1 text-xs font-bold text-[#174D35] tabular-nums">
          {formatINR(record.modal_price)} / q
        </span>
      </td>
      <td className="px-3 py-2.5 tabular-nums">
        {delta === null ? (
          <span className="text-[#65756B]">—</span>
        ) : delta > 0 ? (
          <span className="inline-flex items-center gap-0.5 font-semibold text-[#247A4B]">
            <ArrowUpRight className="h-3.5 w-3.5" />
            {formatINR(delta)} ({pct !== null ? `+${pct.toFixed(2)}%` : ''})
          </span>
        ) : delta < 0 ? (
          <span className="inline-flex items-center gap-0.5 font-semibold text-[#DC5B52]">
            <ArrowDownRight className="h-3.5 w-3.5" />
            {formatINR(Math.abs(delta))} ({pct !== null ? `${pct.toFixed(2)}%` : ''})
          </span>
        ) : (
          <span className="inline-flex items-center gap-0.5 text-[#65756B]">
            <Minus className="h-3 w-3" /> ₹0 (0.00%)
          </span>
        )}
      </td>
      <td className="px-3 py-2.5 text-[#65756B] tabular-nums">{record.report_date}</td>
    </tr>
  );
};
