import React from 'react';
import { X } from 'lucide-react';
import { NAV_ITEMS } from '../../data/demoData';
import { NavPageId } from '../../types/market';
import { AgriPulseLogo, RollingFieldIllustration } from '../common/BrandAssets';
import { NAV_ICONS } from './Sidebar';

interface MobileNavProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
  drawerOpen: boolean;
  onCloseDrawer: () => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  activePage,
  onSelectPage,
  drawerOpen,
  onCloseDrawer,
}) => {
  return (
    <>
      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#1D3025]/40 backdrop-blur-[2px]"
            onClick={onCloseDrawer}
          />
          <div className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#1D3025]/8 px-4 py-4">
              <AgriPulseLogo />
              <button
                type="button"
                onClick={onCloseDrawer}
                aria-label="Close navigation menu"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F8F5] text-[#1D3025] hover:bg-[#FFF8ED]"
              >
                <X className="h-5 w-5" />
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
                      onCloseDrawer();
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex w-full items-center gap-3 rounded-full px-4 py-3 text-left text-sm font-medium ${
                      isActive
                        ? 'bg-[#174D35] text-white'
                        : 'text-[#1D3025] hover:bg-[#FFF8ED]'
                    }`}
                  >
                    <Icon
                      className={`h-4.5 w-4.5 shrink-0 ${
                        isActive ? 'text-[#FFE2AD]' : 'text-[#829187]'
                      }`}
                      strokeWidth={1.85}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3">
              <RollingFieldIllustration />
            </div>
          </div>
        </div>
      )}

      {/* Compact Floating Bottom Navigation (all 6 destinations) */}
      <nav
        aria-label="Bottom navigation"
        className="fixed inset-x-2 bottom-2.5 z-40 mx-auto max-w-xl rounded-2xl border border-[#1D3025]/10 bg-white/95 px-1.5 py-1.5 shadow-lg backdrop-blur-md lg:hidden"
      >
        <div className="grid grid-cols-6 gap-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = NAV_ICONS[item.id];
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectPage(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-medium focus-visible:outline-2 focus-visible:outline-[#174D35] ${
                  isActive
                    ? 'bg-[#174D35] text-white'
                    : 'text-[#829187] hover:bg-[#FFF8ED] hover:text-[#1D3025]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-[#FFE2AD]' : ''
                  }`}
                  strokeWidth={1.9}
                />
                <span className="max-w-full truncate leading-tight">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
