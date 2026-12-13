import React from 'react';
import { LucideIcon } from 'lucide-react';
import { AnimatedCard } from '../motion/MotionPrimitives';

interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  annotation?: React.ReactNode;
  icon: LucideIcon;
  tone?: 'amber' | 'forest' | 'danger' | 'olive';
  badge?: React.ReactNode;
  accentGraphic?: React.ReactNode;
  index?: number;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  annotation,
  icon: Icon,
  tone = 'amber',
  badge,
  accentGraphic,
  index = 0,
}) => {
  const iconBg: Record<NonNullable<MetricCardProps['tone']>, string> = {
    amber: 'bg-[#FFE2AD]/75 text-[#B87520]',
    forest: 'bg-[#EEF7F1] text-[#174D35]',
    danger: 'bg-[#FEF1F0] text-[#DC5B52]',
    olive: 'bg-[#F3F6E6] text-[#658000]',
  };

  return (
    <AnimatedCard
      index={index}
      className="card-surface flex flex-col justify-between p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#65756B]">{label}</p>
          <div className="mt-1.5 text-xl font-bold tracking-tight text-[#192C22] tabular-nums sm:text-2xl">
            {value}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {accentGraphic}
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${iconBg[tone]}`}
            aria-hidden="true"
          >
            <Icon className="h-5 w-5" strokeWidth={1.8} />
          </div>
        </div>
      </div>
      {(annotation || badge) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#192C22]/6 pt-2.5 text-xs text-[#65756B]">
          <span className="min-w-0 truncate">{annotation}</span>
          {badge}
        </div>
      )}
    </AnimatedCard>
  );
};
