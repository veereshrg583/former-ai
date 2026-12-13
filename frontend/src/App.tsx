import { LandingPage } from '@/pages/LandingPage';
import { useEffect, useMemo, useState } from 'react';
import { FloatingAssistant } from '@/components/assistant/FloatingAssistant';
import { AgriPulseDock } from '@/components/layout/AgriPulseDock';
import { Header } from '@/components/layout/Header';
import { Sidebar } from '@/components/layout/Sidebar';
import { AnimatedPage } from '@/components/motion/MotionPrimitives';
import { AssistantProvider } from '@/context/AssistantContext';
import { DEFAULT_COMMODITY, DEFAULT_MARKET } from '@/data/demoData';
import { DataManagementPage } from '@/pages/DataManagementPage';
import { MarketRecommendationPage } from '@/pages/MarketRecommendationPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { PriceForecastingPage } from '@/pages/PriceForecastingPage';
import { SupplyDemandPage } from '@/pages/SupplyDemandPage';
import { WhatIfSimulationPage } from '@/pages/WhatIfSimulationPage';
import {
  Commodity,
  CsvPreviewResult,
  HorizonDays,
  Market,
  NavPageId,
} from '@/types/market';
import { getContextualAlerts } from '@/utils/marketCalculations';

const pages: NavPageId[] = ['overview', 'data-management', 'price-forecasting', 'supply-demand', 'market-recommendation', 'what-if'];

function currentRoute() {
  return pages.find(page => window.location.hash === '#' + page);
}

export function App() {
  const [route, setRoute] = useState(currentRoute);
  const activePage = route ?? 'overview';
  const setActivePage = (page: NavPageId) => { window.location.hash = page; };
  const [commodity, setCommodity] = useState<Commodity>(DEFAULT_COMMODITY);
  const [market, setMarket] = useState<Market>(DEFAULT_MARKET);
  const [horizonDays, setHorizonDays] = useState<HorizonDays>(7);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [simulationArrivalsPct, setSimulationArrivalsPct] = useState(0);
  const [simulationDemandPct, setSimulationDemandPct] = useState(0);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewResult | null>(null);
  const [shareCsvWithAi, setShareCsvWithAi] = useState(false);
  const [activeDatasetId, setActiveDatasetId] = useState<string>('bundled');
  const [activeDatasetLabel, setActiveDatasetLabel] = useState<string>(
    'Karnataka 2023–2024 Historical Dataset'
  );

  useEffect(() => {
    const update = () => {
      setRoute(currentRoute());
      setSidebarOpen(false);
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

  if (!route) return <LandingPage />;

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
      <div className="min-h-screen bg-[#F5F8F5] text-[#192C22]">
        <Sidebar
          activePage={activePage}
          onSelectPage={setActivePage}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <div
          className={`flex min-h-screen flex-col transition-[padding-left] duration-250 ease-out ${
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
            onChangeCommodity={setCommodity}
            onChangeMarket={setMarket}
            onChangeDataset={(id, label) => {
              setActiveDatasetId(id);
              setActiveDatasetLabel(label);
            }}
            onSelectSearchMatch={handleSelectSearchMatch}
          />

          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 pb-28 sm:px-6 lg:pb-32">
            <AnimatedPage pageKey={activePage}>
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
            </AnimatedPage>
          </main>
        </div>

        {/* Primary Floating Apple-Style Glass Dock */}
        <div className={sidebarOpen ? 'lg:hidden' : undefined}>
          <AgriPulseDock
            activePage={activePage}
            onSelectPage={setActivePage}
          />
        </div>

        {/* Global Persistent Draggable AI Assistant */}
        <FloatingAssistant />
      </div>
    </AssistantProvider>
  );
}

export default App;
