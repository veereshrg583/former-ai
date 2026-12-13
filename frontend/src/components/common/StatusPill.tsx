import React from 'react';
import { AlertTriangle, CheckCircle2, TrendingUp } from 'lucide-react';
import { SupplyStatus } from '../../types/market';

interface StatusPillProps {
  status: SupplyStatus;
  size?: 'sm' | 'md';
}

export const StatusPill: React.FC<StatusPillProps> = ({
  status,
  size = 'md',
}) => {
  const styles: Record<
    SupplyStatus,
    { bg: string; text: string; border: string; Icon: typeof TrendingUp }
  > = {
    Surplus: {
      bg: 'bg-[#FFF8ED]',
      text: 'text-[#B87520]',
      border: 'border-[#FFE2AD]',
      Icon: TrendingUp,
    },
    Shortage: {
      bg: 'bg-[#FEF1F0]',
      text: 'text-[#DC5B52]',
      border: 'border-[#F7C6C2]',
      Icon: AlertTriangle,
    },
    Balanced: {
      bg: 'bg-[#EEF7F1]',
      text: 'text-[#174D35]',
      border: 'border-[#C6E6D0]',
      Icon: CheckCircle2,
    },
  };

  const { bg, text, border, Icon } = styles[status];
  const padding = size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${bg} ${text} ${border} ${padding}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      <span>{status}</span>
    </span>
  );
};
