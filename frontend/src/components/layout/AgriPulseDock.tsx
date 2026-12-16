import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ChartSpline,
  Database,
  LayoutDashboard,
  MapPinned,
  Scale,
  SlidersHorizontal,
} from 'lucide-react';
import { Dock, DockIcon, DockItem, DockLabel } from '@/components/ui/dock';
import { cn } from '@/lib/utils';
import { NavPageId } from '@/types/market';
import { useLanguage } from '@/i18n/LanguageContext';

interface AgriPulseDockProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
}

const DOCK_ITEMS: {
  id: NavPageId;
  label: string;
  Icon: typeof LayoutDashboard;
  inactiveIconColor: string;
  inactiveBg: string;
}[] = [
  {
    id: 'overview',
    label: 'Overview',
    Icon: LayoutDashboard,
    inactiveIconColor: 'text-[#174D35]',
    inactiveBg: 'bg-white/75 hover:bg-white',
  },
  {
    id: 'data-management',
    label: 'Data Management',
    Icon: Database,
    inactiveIconColor: 'text-[#658000]',
    inactiveBg: 'bg-[#FFF8ED]/80 hover:bg-white',
  },
  {
    id: 'price-forecasting',
    label: 'Price Forecasting',
    Icon: ChartSpline,
    inactiveIconColor: 'text-[#B87520]',
    inactiveBg: 'bg-[#FFF8ED]/80 hover:bg-white',
  },
  {
    id: 'supply-demand',
    label: 'Supply & Demand',
    Icon: Scale,
    inactiveIconColor: 'text-[#247A4B]',
    inactiveBg: 'bg-white/75 hover:bg-white',
  },
  {
    id: 'market-recommendation',
    label: 'Market Recommendation',
    Icon: MapPinned,
    inactiveIconColor: 'text-[#D97724]',
    inactiveBg: 'bg-[#FFF8ED]/80 hover:bg-white',
  },
  {
    id: 'what-if',
    label: 'What-If Simulation',
    Icon: SlidersHorizontal,
    inactiveIconColor: 'text-[#165E5A]',
    inactiveBg: 'bg-white/75 hover:bg-white',
  },
];

export const AgriPulseDock: React.FC<AgriPulseDockProps> = ({
  activePage,
  onSelectPage,
}) => {
  const prefersReduced = useReducedMotion();
  const { t } = useLanguage();
  const navKeyMap: Partial<Record<NavPageId, string>> = {
    overview: 'nav.overview',
    'data-management': 'nav.dataManagement',
    'price-forecasting': 'nav.priceForecasting',
    'supply-demand': 'nav.supplyDemand',
    'market-recommendation': 'nav.marketRecommendation',
    'what-if': 'nav.whatIf',
  };

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex justify-center px-2.5 pb-[env(safe-area-inset-bottom)] sm:bottom-5"
    >
      <div className="pointer-events-auto">
        <Dock ariaLabel="AgriPulse AI floating navigation dock">
          {DOCK_ITEMS.map((item, idx) => {
            const isActive = activePage === item.id;
            const Icon = item.Icon;
            const tooltipAlignment =
              idx === 0
                ? 'left'
                : idx === DOCK_ITEMS.length - 1
                  ? 'right'
                  : 'center';

            return (
              <DockItem
                key={item.id}
                isActive={isActive}
                ariaLabel={t(navKeyMap[item.id] ?? 'nav.overview')}
                tooltipAlignment={tooltipAlignment}
                onClick={() => onSelectPage(item.id)}
              >
                <DockLabel>{t(navKeyMap[item.id] ?? 'nav.overview')}</DockLabel>
                <DockIcon
                  className={cn(
                    'relative border transition-colors',
                    isActive
                      ? 'border-white/25 bg-gradient-to-br from-[#174D35] to-[#103D29] text-white shadow-md'
                      : cn(
                          'border-white/70 shadow-xs backdrop-blur-md',
                          item.inactiveBg,
                          item.inactiveIconColor
                        )
                  )}
                >
                  <Icon className="h-[22px] w-[22px]" strokeWidth={1.9} />
                </DockIcon>

                {isActive && (
                  <motion.span
                    layoutId="dockActiveIndicator"
                    transition={
                      prefersReduced
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 420, damping: 30 }
                    }
                    aria-hidden="true"
                    className="absolute -bottom-1.5 left-1/2 h-1.5 w-4 -translate-x-1/2 rounded-full bg-[#F4A340] shadow-[0_0_8px_rgba(244,163,64,0.8)]"
                  />
                )}
              </DockItem>
            );
          })}
        </Dock>
      </div>
    </div>
  );
};
