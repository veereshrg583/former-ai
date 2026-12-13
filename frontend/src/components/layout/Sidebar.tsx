import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  BarChart3,
  Database,
  LayoutDashboard,
  MapPin,
  SlidersHorizontal,
  TrendingUp,
  X,
} from 'lucide-react';
import { AgriPulseLogo, RollingFieldIllustration } from '@/components/common/BrandAssets';
import { NAV_ITEMS } from '@/data/demoData';
import { NavPageId } from '@/types/market';

interface SidebarProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
  open: boolean;
  onClose: () => void;
}

export const NAV_ICONS: Record<NavPageId, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  'data-management': Database,
  'price-forecasting': TrendingUp,
  'supply-demand': BarChart3,
  'market-recommendation': MapPin,
  'what-if': SlidersHorizontal,
};

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onSelectPage,
  open,
  onClose,
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Mobile backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-[#192C22]/35 backdrop-blur-xs lg:hidden"
            aria-hidden="true"
          />

          <motion.aside
            aria-label="Sidebar navigation"
            initial={prefersReduced ? false : { x: -270 }}
            animate={{ x: 0 }}
            exit={prefersReduced ? undefined : { x: -270 }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#192C22]/8 bg-white/95 shadow-xl backdrop-blur-md lg:z-30 lg:shadow-none"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#192C22]/6 px-4 py-4">
              <a href="#home" aria-label="Back to AgriPulse home"><AgriPulseLogo /></a>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close sidebar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#192C22]/10 bg-[#F5F8F5] text-[#192C22] hover:bg-[#FFF8ED] focus-visible:outline-2 focus-visible:outline-[#174D35]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = NAV_ICONS[item.id];
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectPage(item.id);
                      if (window.innerWidth < 1024) onClose();
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group relative flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#174D35] ${
                      isActive
                        ? 'text-white'
                        : 'text-[#192C22]/85 hover:bg-[#FFF8ED]/80 hover:text-[#192C22]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="sidebarActivePill"
                        transition={
                          prefersReduced
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 380, damping: 32 }
                        }
                        className="absolute inset-0 rounded-2xl bg-gradient-to-r from-[#174D35] to-[#103D29] shadow-sm"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={`relative z-10 h-4.5 w-4.5 shrink-0 ${
                        isActive
                          ? 'text-[#FFE2AD]'
                          : 'text-[#65756B] group-hover:text-[#B87520]'
                      }`}
                      strokeWidth={1.9}
                    />
                    <span className="relative z-10 leading-snug">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 pt-1">
              <RollingFieldIllustration />
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
