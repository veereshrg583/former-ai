import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  BadgeIndianRupee,
  BarChart3,
  Bell,
  Briefcase,
  ClipboardList,
  Database,
  Handshake,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  PackageCheck,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sprout,
  Store,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { AgriPulseLogo, RollingFieldIllustration } from '@/components/common/BrandAssets';
import { useAuth } from '@/context/AuthContext';
import { NavPageId } from '@/types/market';
import { useLanguage } from '@/i18n/LanguageContext';

interface SidebarProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
  open: boolean;
  onClose: () => void;
}

interface SidebarNavItem {
  id: NavPageId;
  label: string;
  icon: typeof LayoutDashboard;
}

export const NAV_ICONS: Record<string, typeof LayoutDashboard> = {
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
  const { t } = useLanguage();
  const { user } = useAuth();
  const isBuyer = user?.active_role === 'buyer';

  const marketplaceItems: SidebarNavItem[] = isBuyer
    ? [
        { id: 'buyer-home', label: 'Home', icon: ShoppingBag },
        { id: 'my-requests', label: 'Buy Products', icon: ClipboardList },
        { id: 'browse-produce', label: 'Browse Products', icon: Store },
        { id: 'sell-requests', label: 'Incoming Requests', icon: Briefcase },
        { id: 'offers', label: 'Live Offers', icon: BadgeIndianRupee },
        { id: 'deals', label: 'My Purchases', icon: Handshake },
        { id: 'messages', label: 'Messages', icon: MessageSquare },
        { id: 'notifications', label: 'Notifications', icon: Bell },
      ]
    : [
        { id: 'farmer-home', label: 'Home', icon: Sprout },
        { id: 'sell-produce', label: 'Sell Products', icon: Store },
        { id: 'my-listings', label: 'My Products', icon: PackageCheck },
        { id: 'buy-requests', label: 'Incoming Requests', icon: Search },
        { id: 'offers', label: 'Live Offers', icon: BadgeIndianRupee },
        { id: 'deals', label: 'My Deals', icon: Handshake },
        { id: 'messages', label: 'Messages', icon: MessageSquare },
        { id: 'notifications', label: 'Notifications', icon: Bell },
      ];

  const intelligenceItems: SidebarNavItem[] = isBuyer
    ? [
        { id: 'price-intelligence', label: 'Price Intelligence', icon: TrendingUp },
        { id: 'overview', label: 'Live Mandi Board', icon: LayoutDashboard },
        { id: 'price-forecasting', label: 'Historical Trends', icon: BarChart3 },
      ]
    : [
        { id: 'overview', label: 'Market Intelligence', icon: LayoutDashboard },
        { id: 'price-forecasting', label: t('nav.priceForecasting'), icon: TrendingUp },
        { id: 'supply-demand', label: t('nav.supplyDemand'), icon: BarChart3 },
        { id: 'market-recommendation', label: t('nav.marketRecommendation'), icon: MapPin },
      ];

  const advancedItems: SidebarNavItem[] = [
    { id: 'data-management', label: t('nav.dataManagement'), icon: Database },
    { id: 'what-if', label: t('nav.whatIf'), icon: SlidersHorizontal },
    { id: 'profile', label: 'Profile and Settings', icon: UserCheck },
    ...(user?.admin_role && user.admin_role !== 'none'
      ? [{ id: 'admin-console' as NavPageId, label: 'Admin Console', icon: ShieldCheck }]
      : []),
  ];

  const renderGroup = (title: string, items: SidebarNavItem[]) => (
    <div className="space-y-1">
      <div className="px-3.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#65756B]">
        {title}
      </div>
      {items.map((item) => {
        const Icon = item.icon;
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
            className={`group relative flex w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-left text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#174D35] ${
              isActive
                ? 'bg-[#174D35] text-white shadow-sm'
                : 'text-[#192C22]/85 hover:bg-[#FFF8ED]/80 hover:text-[#192C22]'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" strokeWidth={1.85} />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <AnimatePresence>
      {open && (
        <>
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
              <a href="#home" aria-label="Back to AgriPulse home">
                <AgriPulseLogo />
              </a>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close sidebar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#192C22]/10 bg-[#F5F8F5] text-[#192C22] hover:bg-[#FFF8ED] focus-visible:outline-2 focus-visible:outline-[#174D35]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
              {renderGroup(isBuyer ? 'Buyer Marketplace' : 'Farmer Marketplace', marketplaceItems)}
              {renderGroup('Market Intelligence', intelligenceItems)}
              {renderGroup('Advanced Analytics', advancedItems)}
            </nav>

            <div className="border-t border-[#192C22]/6 p-3">
              <div className="h-14 w-full overflow-hidden rounded-xl opacity-80">
                <RollingFieldIllustration />
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
