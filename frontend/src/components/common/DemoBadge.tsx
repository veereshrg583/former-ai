import React from 'react';
import { BrainCircuit, Database } from 'lucide-react';
import { useLiveMarketStatusSnapshot } from '@/services/liveMarketStatusStore';
import { formatISTTimestamp } from '@/utils/formatters';

interface DemoBadgeProps {
  compact?: boolean;
  className?: string;
  datasetId?: string;
  importedDatasetLabel?: string | null;
}

function getDatasetLabel(
  datasetId?: string,
  importedDatasetLabel?: string | null
): { label: string; isSynthetic: boolean } {
  if (datasetId === 'synthetic') {
    return { label: 'Synthetic Dataset', isSynthetic: true };
  }
  if (datasetId && datasetId !== 'bundled' && datasetId !== 'historical') {
    return {
      label: importedDatasetLabel ? `Imported: ${importedDatasetLabel}` : 'Imported Dataset',
      isSynthetic: false,
    };
  }
  return { label: 'Historical Dataset', isSynthetic: false };
}

export const DemoBadge: React.FC<DemoBadgeProps> = ({
  compact = false,
  className = '',
  datasetId = 'historical',
  importedDatasetLabel = null,
}) => {
  const live = useLiveMarketStatusSnapshot();
  const forecastSource = datasetId === 'synthetic' ? 'Synthetic Data'
    : ['bundled', 'historical'].includes(datasetId) ? 'Historical Model' : 'Imported Data';
  const dataset = getDatasetLabel(datasetId, importedDatasetLabel);

  const govBadge = (() => {
    switch (live.status) {
      case 'connected':
        return {
          cls: 'border-[#C6E6D0] bg-[#EEF7F1] text-[#174D35]',
          dot: 'bg-[#247A4B]',
          pulse: true,
          label:
            live.recordCount > 0
              ? `AGMARKNET Connected · ${live.recordCount}`
              : 'AGMARKNET Connected',
        };
      case 'cached':
        return {
          cls: 'border-[#FFE2AD] bg-[#FFF8ED] text-[#B87520]',
          dot: 'bg-[#F4A340]',
          pulse: false,
          label:
            live.recordCount > 0
              ? `Cached Market Data · ${live.recordCount}`
              : 'Cached Market Data',
        };
      case 'historical':
        return {
          cls: 'border-[#F4A340]/45 bg-[#FFF8ED] text-[#658000]',
          dot: 'bg-[#658000]',
          pulse: false,
          label: 'Historical (Not Live)',
        };
      case 'loading':
        return {
          cls: 'border-[#FFE2AD] bg-[#FFF8ED] text-[#B87520]',
          dot: 'bg-[#F4A340]',
          pulse: true,
          label: 'Connecting AGMARKNET...',
        };
      default:
        return {
          cls: 'border-[#F7C6C2] bg-[#FEF1F0] text-[#DC5B52]',
          dot: 'bg-[#DC5B52]',
          pulse: false,
          label: 'Government Feed Unavailable',
        };
    }
  })();

  const govTooltip = [
    live.statusMessage,
    live.latestReportDate ? `Report: ${live.latestReportDate}` : null,
    live.fetchedAt ? `Refreshed: ${formatISTTimestamp(live.fetchedAt)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      role="status"
      aria-label={`${govBadge.label} | ${dataset.label} | ML Forecast ${forecastSource}`}
      className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}
    >
      {/* 1. Government API Status */}
      <span
        title={govTooltip}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${govBadge.cls}`}
      >
        <span className="relative flex h-2 w-2 shrink-0">
          {govBadge.pulse && (
            <span
              className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-70 ${govBadge.dot}`}
            />
          )}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${govBadge.dot}`} />
        </span>
        <span className="truncate">{govBadge.label}</span>
      </span>

      {/* 2. Analytics Dataset Indicator */}
      <span
        title={`Active analytics dataset: ${dataset.label}`}
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
          dataset.isSynthetic
            ? 'border-[#FFE2AD] bg-[#FFF8ED] text-[#B87520]'
            : 'border-[#192C22]/12 bg-white/80 text-[#174D35]'
        }`}
      >
        <Database className="h-3 w-3 shrink-0" />
        <span className="truncate">{dataset.label}</span>
      </span>

      {/* 3. Forecast Indicator */}
      {!compact && (
        <span
          title="Price forecasts are modeled estimates from historical data, separate from live AGMARKNET reports"
          className="hidden items-center gap-1 rounded-full border border-[#192C22]/10 bg-[#F5F8F5] px-2.5 py-0.5 text-[11px] font-medium text-[#65756B] xl:inline-flex"
        >
          <BrainCircuit className="h-3 w-3 shrink-0 text-[#247A4B]" />
          <span>ML Forecast · {forecastSource}</span>
        </span>
      )}
    </div>
  );
};
