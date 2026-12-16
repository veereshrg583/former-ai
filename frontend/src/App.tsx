import './dashboard.css';
import { LandingPage } from '@/pages/LandingPage';
import { lazy, Suspense, useEffect, useMemo, useState, useRef } from 'react';
import { FloatingAssistant } from '@/components/assistant/FloatingAssistant';
import { AgriPulseDock } from '@/components/layout/AgriPulseDock';
import { Header } from '@/components/layout/Header';
import { Sidebar } from '@/components/layout/Sidebar';
import { AnimatedPage } from '@/components/motion/MotionPrimitives';
import { AssistantProvider } from '@/context/AssistantContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { NotificationProvider } from '@/context/NotificationContext';
import { NotificationToastStack } from '@/components/notifications/NotificationToastStack';
import { LanguageProvider } from '@/i18n/LanguageContext';
import {
  BadgeIndianRupee,
  Home,
  MessageSquare,
  ShoppingBag,
  Sprout,
  UserCheck,
} from 'lucide-react';
import { DEFAULT_COMMODITY, DEFAULT_MARKET } from '@/data/demoData';
import { CommodityCategory } from '@/utils/buyerMarketplace';
import { ProductListing } from '@/services/marketplaceService';
import { MarketplacePlaceholderSection } from '@/pages/MarketplaceHomePage';
import { UserRole } from '@/services/authService';
import {
  Commodity,
  CsvPreviewResult,
  HorizonDays,
  Market,
  NavPageId,
} from '@/types/market';
import { getContextualAlerts } from '@/utils/marketCalculations';

const AuthPage = lazy(() => import('@/pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const OnboardingPage = lazy(() => import('@/pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const MessagesPage = lazy(() => import('@/pages/marketplace/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const AdminConsolePage = lazy(() => import('@/pages/admin/AdminConsolePage').then((m) => ({ default: m.AdminConsolePage })));
const DataManagementPage = lazy(() => import('@/pages/DataManagementPage').then((m) => ({ default: m.DataManagementPage })));
const BrowseProductsPage = lazy(() => import('@/pages/buyer/BrowseProductsPage').then((m) => ({ default: m.BrowseProductsPage })));
const BuyerHomePage = lazy(() => import('@/pages/buyer/BuyerHomePage').then((m) => ({ default: m.BuyerHomePage })));
const BuyerIncomingRequestsPage = lazy(() => import('@/pages/buyer/BuyerIncomingRequestsPage').then((m) => ({ default: m.BuyerIncomingRequestsPage })));
const BuyerLiveOffersPage = lazy(() => import('@/pages/buyer/BuyerLiveOffersPage').then((m) => ({ default: m.BuyerLiveOffersPage })));
const BuyerPriceIntelligencePage = lazy(() => import('@/pages/buyer/BuyerPriceIntelligencePage').then((m) => ({ default: m.BuyerPriceIntelligencePage })));
const BuyProductsPage = lazy(() => import('@/pages/buyer/BuyProductsPage').then((m) => ({ default: m.BuyProductsPage })));
const MyPurchasesPage = lazy(() => import('@/pages/buyer/MyPurchasesPage').then((m) => ({ default: m.MyPurchasesPage })));
const FarmerHomePage = lazy(() => import('@/pages/farmer/FarmerHomePage').then((m) => ({ default: m.FarmerHomePage })));
const IncomingRequestsPage = lazy(() => import('@/pages/farmer/IncomingRequestsPage').then((m) => ({ default: m.IncomingRequestsPage })));
const LiveOffersPage = lazy(() => import('@/pages/farmer/LiveOffersPage').then((m) => ({ default: m.LiveOffersPage })));
const MyDealsPage = lazy(() => import('@/pages/farmer/MyDealsPage').then((m) => ({ default: m.MyDealsPage })));
const MyProductsPage = lazy(() => import('@/pages/farmer/MyProductsPage').then((m) => ({ default: m.MyProductsPage })));
const SellProductsPage = lazy(() => import('@/pages/farmer/SellProductsPage').then((m) => ({ default: m.SellProductsPage })));
const MarketRecommendationPage = lazy(() => import('@/pages/MarketRecommendationPage').then((m) => ({ default: m.MarketRecommendationPage })));
const OverviewPage = lazy(() => import('@/pages/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const PriceForecastingPage = lazy(() => import('@/pages/PriceForecastingPage').then((m) => ({ default: m.PriceForecastingPage })));
const ProfileSettingsPage = lazy(() => import('@/pages/ProfileSettingsPage').then((m) => ({ default: m.ProfileSettingsPage })));
const SupplyDemandPage = lazy(() => import('@/pages/SupplyDemandPage').then((m) => ({ default: m.SupplyDemandPage })));
const WhatIfSimulationPage = lazy(() => import('@/pages/WhatIfSimulationPage').then((m) => ({ default: m.WhatIfSimulationPage })));

const PageLoader = () => (
  <div className="flex items-center justify-center py-16 text-sm font-medium text-emerald-900/70">
    Loading page…
  </div>
);

const MARKETPLACE_SECTIONS: MarketplacePlaceholderSection[] = [
  'farmer-home',
  'buyer-home',
  'sell-produce',
  'my-listings',
  'buy-requests',
  'browse-produce',
  'my-requests',
  'sell-requests',
  'offers',
  'deals',
  'messages',
  'notifications',
];

const pages: NavPageId[] = [
  ...MARKETPLACE_SECTIONS,
  'profile',
  'admin-console',
  'price-intelligence',
  'overview',
  'data-management',
  'price-forecasting',
  'supply-demand',
  'market-recommendation',
  'what-if',
];

function currentRoute() {
  const hash = window.location.hash.split('?')[0];
  return pages.find(page => hash === '#' + page);
}

function isOnboardingHash() {
  return window.location.hash.split('?')[0] === '#onboarding';
}

function getAuthRoute(): { mode: 'login' | 'register'; next: string; role: UserRole } | null {
  const raw = window.location.hash;
  const [base, query] = raw.split('?');
  if (base !== '#login' && base !== '#register') return null;
  const params = new URLSearchParams(query ?? '');
  const roleParam = params.get('role');
  const role: UserRole = roleParam === 'buyer' ? 'buyer' : 'farmer';
  const next = params.get('next') || (role === 'buyer' ? 'buyer-home' : 'farmer-home');
  return { mode: base === '#register' ? 'register' : 'login', next, role };
}

export function AppContent() {
  const { isAuthenticated, authLoading, user } = useAuth();
  const [route, setRoute] = useState(currentRoute);
  const [onboardingRoute, setOnboardingRoute] = useState(isOnboardingHash);
  const [authRoute, setAuthRoute] = useState(getAuthRoute);
  const activePage = route ?? 'overview';
  const setActivePage = (page: NavPageId) => { window.location.hash = page; };
  const [commodity, setCommodity] = useState<Commodity>(DEFAULT_COMMODITY);
  const [market, setMarket] = useState<Market>(DEFAULT_MARKET);
  const [horizonDays, setHorizonDays] = useState<HorizonDays>(7);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [simulationArrivalsPct, setSimulationArrivalsPct] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [simulationDemandPct, setSimulationDemandPct] = useState(0);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewResult | null>(null);
  const [shareCsvWithAi, setShareCsvWithAi] = useState(false);
  const [activeDatasetId, setActiveDatasetId] = useState<string>('bundled');
  const [activeDatasetLabel, setActiveDatasetLabel] = useState<string>(
    'Karnataka 2023–2024 Historical Dataset'
  );
  const [buyerBrowseQuery, setBuyerBrowseQuery] = useState('');
  const [buyerBrowseCategory, setBuyerBrowseCategory] = useState<CommodityCategory | 'All'>('All');
  const [inquiryPrefillListing, setInquiryPrefillListing] = useState<ProductListing | null>(null);

  useEffect(() => {
    const update = () => {
      setRoute(currentRoute());
      setOnboardingRoute(isOnboardingHash());
      setAuthRoute(getAuthRoute());
      setSidebarOpen(false);
      scroller.current?.scrollTo(0, 0);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  const alerts = useMemo(
    () => getContextualAlerts(commodity, market),
    [commodity, market]
  );

  const handleSelectSearchMatch = (c: Commodity, m: Market) => {
    setCommodity(c);
    setMarket(m);
    setActivePage('overview');
  };

  const showAuthScreen =
    authRoute !== null ||
    ((route !== undefined || onboardingRoute) && !authLoading && !isAuthenticated);
  const effectiveAuthMode = authRoute?.mode ?? 'login';
  const effectiveAuthRole: UserRole = authRoute?.role ?? 'farmer';
  const effectiveNext = authRoute?.next ?? route ?? 'farmer-home';

  if ((route !== undefined || onboardingRoute) && authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F8F5] text-sm font-semibold text-[#174D35]">
        Verifying AgriPulse AI session...
      </div>
    );
  }

  if (showAuthScreen) {
    return (
      <Suspense fallback={<PageLoader />}>
        <AuthPage
          initialMode={effectiveAuthMode}
          initialRole={effectiveAuthRole}
          redirectTarget={effectiveNext}
          onSuccess={(target) => {
            window.location.hash = target;
          }}
          onBackHome={() => {
            window.location.hash = 'home';
          }}
        />
      </Suspense>
    );
  }

  if (
    isAuthenticated &&
    user &&
    (onboardingRoute || (route !== undefined && !user.onboarding_completed))
  ) {
    return (
      <Suspense fallback={<PageLoader />}>
        <OnboardingPage
          onComplete={(targetHash) => {
            window.location.hash = targetHash;
          }}
        />
      </Suspense>
    );
  }

  return (
    <AssistantProvider
      dashboard={{
        activePage,
        commodity,
        market,
        horizonDays,
        datasetId: activeDatasetId,
        datasetLabel: activeDatasetLabel,
        simulationArrivalsPct,
        simulationDemandPct,
        csvPreview,
        shareCsvWithAi,
      }}
      actions={{
        onNavigate: setActivePage,
        onChangeCommodity: setCommodity,
        onChangeMarket: setMarket,
        onChangeHorizon: setHorizonDays,
        onChangeSimulation: (arr, dem) => {
          setSimulationArrivalsPct(arr);
          setSimulationDemandPct(dem);
        },
        onSetCsvPreview: setCsvPreview,
        onSetShareCsvWithAi: setShareCsvWithAi,
      }}
    >
      {!route ? (
        <>
          <LandingPage />
          <FloatingAssistant />
        </>
      ) : (
      <div className="min-h-screen bg-[#F5F8F5] text-[#192C22]">
        <Sidebar
          activePage={activePage}
          onSelectPage={setActivePage}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <div
          ref={scroller}
          className={`ap-scroll flex flex-col transition-[padding-left] duration-250 ease-out ${
            sidebarOpen ? 'lg:pl-64' : 'lg:pl-0'
          }`}
        >
          <Header
            activePage={activePage}
            commodity={commodity}
            market={market}
            datasetId={activeDatasetId}
            importedDatasetLabel={
              activeDatasetId !== 'bundled' && activeDatasetId !== 'synthetic'
                ? activeDatasetLabel
                : null
            }
            alerts={alerts}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((o) => !o)}
            onNavigate={setActivePage}
            onChangeCommodity={setCommodity}
            onChangeMarket={setMarket}
            onChangeDataset={(id, label) => {
              setActiveDatasetId(id);
              setActiveDatasetLabel(label);
            }}
            onSelectSearchMatch={handleSelectSearchMatch}
          />

          <main className={`ap-main mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 pb-24 sm:px-6 lg:pb-8 ${sidebarOpen ? "ap-expanded" : ""}`}>
            <AnimatedPage pageKey={activePage}>
              <Suspense fallback={<PageLoader />}>
              {activePage === 'farmer-home' && (
                <FarmerHomePage onNavigate={setActivePage} />
              )}
              {activePage === 'sell-produce' && <SellProductsPage />}
              {activePage === 'my-listings' && <MyProductsPage />}
              {activePage === 'buy-requests' && <IncomingRequestsPage />}
              {activePage === 'offers' && user?.active_role !== 'buyer' && <LiveOffersPage />}
              {activePage === 'deals' && user?.active_role !== 'buyer' && <MyDealsPage />}
              {activePage === 'buyer-home' && (
                <BuyerHomePage
                  onNavigate={setActivePage}
                  onQuickSearch={(q, cat) => {
                    setBuyerBrowseQuery(q);
                    setBuyerBrowseCategory(cat ?? 'All');
                  }}
                />
              )}
              {activePage === 'my-requests' && (
                <BuyProductsPage
                  prefillListing={inquiryPrefillListing}
                  onClearPrefill={() => setInquiryPrefillListing(null)}
                />
              )}
              {activePage === 'browse-produce' && (
                <BrowseProductsPage
                  initialQuery={buyerBrowseQuery}
                  initialCategory={buyerBrowseCategory}
                  onNavigate={setActivePage}
                  onRequestToBuy={(listing) => {
                    setInquiryPrefillListing(listing);
                    setActivePage('my-requests');
                  }}
                />
              )}
              {activePage === 'sell-requests' && <BuyerIncomingRequestsPage />}
              {activePage === 'offers' && user?.active_role === 'buyer' && <BuyerLiveOffersPage />}
              {activePage === 'deals' && user?.active_role === 'buyer' && <MyPurchasesPage />}
              {activePage === 'price-intelligence' && (
                <BuyerPriceIntelligencePage onNavigate={setActivePage} />
              )}
              {activePage === 'notifications' && (
                <NotificationsPage onNavigate={setActivePage} />
              )}
              {activePage === 'messages' && <MessagesPage />}
              {activePage === 'profile' && <ProfileSettingsPage />}
              {activePage === 'admin-console' && user?.admin_role && user.admin_role !== 'none' && (
                <AdminConsolePage />
              )}
              {activePage === 'overview' && (
                <OverviewPage
                  commodity={commodity}
                  market={market}
                  horizonDays={horizonDays}
                  onChangeHorizon={setHorizonDays}
                  onNavigate={setActivePage}
                  alerts={alerts}
                  datasetId={activeDatasetId}
                  datasetLabel={activeDatasetLabel}
                />
              )}
              {activePage === 'data-management' && (
                <DataManagementPage
                  onPreviewChange={setCsvPreview}
                  shareCsvWithAi={shareCsvWithAi}
                  onToggleShareCsvWithAi={setShareCsvWithAi}
                  activeDatasetId={activeDatasetId}
                  onActivateDataset={(id, label) => {
                    setActiveDatasetId(id);
                    setActiveDatasetLabel(label);
                  }}
                />
              )}
              {activePage === 'price-forecasting' && (
                <PriceForecastingPage
                  commodity={commodity}
                  market={market}
                  horizonDays={horizonDays}
                  onChangeHorizon={setHorizonDays}
                  datasetId={activeDatasetId}
                  datasetLabel={activeDatasetLabel}
                />
              )}
              {activePage === 'supply-demand' && (
                <SupplyDemandPage
                  commodity={commodity}
                  market={market}
                  alerts={alerts}
                />
              )}
              {activePage === 'market-recommendation' && (
                <MarketRecommendationPage
                  commodity={commodity}
                  originMarket={market}
                />
              )}
              {activePage === 'what-if' && (
                <WhatIfSimulationPage
                  commodity={commodity}
                  market={market}
                  datasetId={activeDatasetId}
                  arrivalsDeltaPct={simulationArrivalsPct}
                  demandDeltaPct={simulationDemandPct}
                  onChangeSimulation={(arr, dem) => {
                    setSimulationArrivalsPct(arr);
                    setSimulationDemandPct(dem);
                  }}
                />
              )}
              </Suspense>
            </AnimatedPage>
          </main>
        </div>

          {user?.active_role === 'farmer' && (
            <nav
              aria-label="Farmer mobile navigation"
              className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden"
            >
              <div className="grid grid-cols-5">
                {(
                  [
                    { id: 'farmer-home', label: 'Home', Icon: Home },
                    { id: 'sell-produce', label: 'Sell', Icon: Sprout },
                    { id: 'offers', label: 'Offers', Icon: BadgeIndianRupee },
                    { id: 'messages', label: 'Messages', Icon: MessageSquare },
                    { id: 'profile', label: 'Profile', Icon: UserCheck },
                  ] as { id: NavPageId; label: string; Icon: typeof Home }[]
                ).map(({ id, label, Icon }) => {
                  const isActive = activePage === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActivePage(id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold ${
                        isActive ? 'text-[#174D35]' : 'text-slate-500'
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
          {user?.active_role === 'buyer' && (
            <nav
              aria-label="Buyer mobile navigation"
              className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden"
            >
              <div className="grid grid-cols-5">
                {(
                  [
                    { id: 'buyer-home', label: 'Home', Icon: Home },
                    { id: 'my-requests', label: 'Buy', Icon: ShoppingBag },
                    { id: 'offers', label: 'Offers', Icon: BadgeIndianRupee },
                    { id: 'messages', label: 'Messages', Icon: MessageSquare },
                    { id: 'profile', label: 'Profile', Icon: UserCheck },
                  ] as { id: NavPageId; label: string; Icon: typeof Home }[]
                ).map(({ id, label, Icon }) => {
                  const isActive = activePage === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActivePage(id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold ${
                        isActive ? 'text-[#174D35]' : 'text-slate-500'
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
          <div className="hidden lg:block">
            <AgriPulseDock activePage={activePage} onSelectPage={setActivePage} />
          </div>
          {/* Global Persistent Live Notifications & Draggable AI Assistant */}
          <NotificationToastStack onNavigate={setActivePage} />
          <FloatingAssistant />
      </div>
      )}
    </AssistantProvider>
  );
}

export function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <NotificationProvider>
          <AppContent />
        </NotificationProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}

export default App;
