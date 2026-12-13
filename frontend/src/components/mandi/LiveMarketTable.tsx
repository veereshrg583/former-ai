import React from 'react';
import { FlashDirection } from '@/hooks/usePriceChange';
import { makeRecordKey } from '@/hooks/useMarketFilters';
import { LiveBoardRecord } from '@/services/marketService';
import { LiveMarketRow } from './LiveMarketRow';

interface LiveMarketTableProps {
  records: LiveBoardRecord[];
  favorites: string[];
  flashes: Record<string, FlashDirection>;
  containerRef: React.RefObject<HTMLDivElement>;
  canScroll: boolean;
  onToggleFavorite: (key: string) => void;
  onSelectRow: (record: LiveBoardRecord) => void;
  onPausedReason: (reason: string, active: boolean) => void;
  onManualScroll: () => void;
  maxHeightClass?: string;
}

export const LiveMarketTable: React.FC<LiveMarketTableProps> = ({
  records,
  favorites,
  flashes,
  containerRef,
  canScroll,
  onToggleFavorite,
  onSelectRow,
  onPausedReason,
  onManualScroll,
  maxHeightClass = 'h-[356px]',
}) => {
  const renderRows = (isClone: boolean) =>
    records.map((rec, idx) => {
      const k = makeRecordKey(rec);
      return (
        <LiveMarketRow
          key={isClone ? `clone-${k}-${idx}` : `${k}-${idx}`}
          record={rec}
          isFavorite={favorites.includes(k)}
          flash={isClone ? undefined : flashes[k]}
          onToggleFavorite={(e) => {
            e.stopPropagation();
            onToggleFavorite(k);
          }}
          onSelect={() => onSelectRow(rec)}
        />
      );
    });

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#192C22]/10 bg-white/85">
      {/* Subtle Top & Bottom Fade Masks */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-9 z-10 h-3 bg-gradient-to-b from-white/80 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-5 bg-gradient-to-t from-white/90 to-transparent"
      />

      <div
        ref={containerRef}
        onMouseEnter={() => onPausedReason('hover', true)}
        onMouseLeave={() => onPausedReason('hover', false)}
        onTouchStart={() => onPausedReason('touch', true)}
        onTouchEnd={() => onPausedReason('touch', false)}
        onFocus={() => onPausedReason('focus', true)}
        onBlur={() => onPausedReason('focus', false)}
        onWheel={onManualScroll}
        className={`${maxHeightClass} overflow-y-auto`}
      >
        <table className="w-full min-w-[820px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-20 bg-[#174D35] text-[#FFF8ED] shadow-xs">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Crop</th>
              <th className="px-3 py-2.5 font-semibold">Commodity</th>
              <th className="px-3 py-2.5 font-semibold">Market</th>
              <th className="px-3 py-2.5 font-semibold">District</th>
              <th className="px-3 py-2.5 font-semibold">Variety</th>
              <th className="px-3 py-2.5 font-semibold">Min Price</th>
              <th className="px-3 py-2.5 font-semibold">Max Price</th>
              <th className="px-3 py-2.5 font-semibold">Modal Price</th>
              <th className="px-3 py-2.5 font-semibold">Price Change</th>
              <th className="px-3 py-2.5 font-semibold">Report Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#192C22]/6">
            {renderRows(false)}
          </tbody>
          {canScroll && (
            <tbody aria-hidden="true" className="divide-y divide-[#192C22]/6">
              {renderRows(true)}
            </tbody>
          )}
        </table>
      </div>
    </div>
  );
};
