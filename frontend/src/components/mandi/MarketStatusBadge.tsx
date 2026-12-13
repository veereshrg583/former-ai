import React from 'react';
import { BoardConnectionStatus } from '@/hooks/useLiveMarketPrices';

interface MarketStatusBadgeProps {
  status: BoardConnectionStatus;
  message: string;
}

export const MarketStatusBadge: React.FC<MarketStatusBadgeProps> = ({
  status,
  message,
}) => {
  const styles: Record<
    BoardConnectionStatus,
    { bg: string; dot: string; text: string; label: string; pulse?: boolean }
  > = {
    loading: {
      bg: 'bg-[#FFF8ED] border-[#FFE2AD]',
      dot: 'bg-[#F4A340]',
      text: 'text-[#B87520]',
      label: 'Connecting...',
      pulse: true,
    },
    connected: {
      bg: 'bg-[#EEF7F1] border-[#C6E6D0]',
      dot: 'bg-[#247A4B]',
      text: 'text-[#174D35]',
      label: 'AGMARKNET Connected',
      pulse: true,
    },
    cached: {
      bg: 'bg-[#FFF8ED] border-[#FFE2AD]',
      dot: 'bg-[#F4A340]',
      text: 'text-[#B87520]',
      label: 'Cached Market Data',
    },
    historical: {
      bg: 'bg-[#FFF8ED] border-[#F4A340]/45',
      dot: 'bg-[#658000]',
      text: 'text-[#658000]',
      label: 'Historical (Not Live)',
    },
    offline: {
      bg: 'bg-[#FEF1F0] border-[#F7C6C2]',
      dot: 'bg-[#DC5B52]',
      text: 'text-[#DC5B52]',
      label: 'Government Feed Unavailable',
    },
    unconfigured: {
      bg: 'bg-[#FEF1F0] border-[#F7C6C2]',
      dot: 'bg-[#DC5B52]',
      text: 'text-[#DC5B52]',
      label: 'Not Configured',
    },
    unavailable: {
      bg: 'bg-[#FEF1F0] border-[#F7C6C2]',
      dot: 'bg-[#DC5B52]',
      text: 'text-[#DC5B52]',
      label: 'Government Feed Unavailable',
    },
  };

  const s = styles[status];

  return (
    <span
      title={message}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${s.bg} ${s.text}`}
    >
      <span className="relative flex h-2 w-2">
        {s.pulse && (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${s.dot}`}
          />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${s.dot}`} />
      </span>
      <span>{s.label}</span>
    </span>
  );
};
