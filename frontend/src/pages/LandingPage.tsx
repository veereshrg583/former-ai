import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BadgeIndianRupee,
  CheckCircle2,
  ClipboardList,
  Handshake,
  MapPin,
  Menu,
  MessageSquare,
  Scale,
  ShoppingBag,
  Sparkles,
  Sprout,
  Store,
  TrendingUp,
  X,
} from 'lucide-react';
import { AnimatedLogo } from '@/components/brand/AnimatedLogo';
import { LanguageSelector } from '@/components/common/LanguageSelector';
import { AiAssistantShowcase } from '@/components/hero/AiAssistantShowcase';
import { useAuth } from '@/context/AuthContext';
import { useAssistantContext } from '@/context/AssistantContext';
import { useLanguage } from '@/i18n/LanguageContext';
import farmerHero from '@/assets/farmer-tomato-sunrise.jpg';
import { fetchLiveMarketBoard, LiveBoardRecord } from '@/services/marketService';
import './landing.css';

export function LandingPage() {
  const { t } = useLanguage();
  const { isAuthenticated, user } = useAuth();
  const { setIsOpen, setIsMinimized } = useAssistantContext();
  const [menu, setMenu] = useState(false);
  const [liveRows, setLiveRows] = useState<LiveBoardRecord[]>([]);
  const [liveMeta, setLiveMeta] = useState<{
    status: string;
    reportDate: string | null;
    loading: boolean;
  }>({ status: 'loading', reportDate: null, loading: true });

  useEffect(() => {
    const controller = new AbortController();
    fetchLiveMarketBoard({ state: 'Karnataka', limit: 15 }, controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      if (res.ok && res.data.records.length > 0) {
        setLiveRows(res.data.records.slice(0, 5));
        setLiveMeta({
          status: res.data.connection_status,
          reportDate: res.data.latest_report_date,
          loading: false,
        });
      } else {
        setLiveRows([]);
        setLiveMeta({
          status: res.ok ? res.data.connection_status : res.reason,
          reportDate: null,
          loading: false,
        });
      }
    });
    return () => controller.abort();
  }, []);

  const visit = (id: string) => {
    setMenu(false);
    const section = document.getElementById(id);
    section?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  };

  const openAssistant = () => {
    setMenu(false);
    setIsMinimized(false);
    setIsOpen(true);
  };

  const workflowSteps = [
    {
      step: '01',
      icon: ClipboardList,
      title: t('landing.step1.title'),
      desc: t('landing.step1.desc'),
    },
    {
      step: '02',
      icon: MapPin,
      title: t('landing.step2.title'),
      desc: t('landing.step2.desc'),
    },
    {
      step: '03',
      icon: BadgeIndianRupee,
      title: t('landing.step3.title'),
      desc: t('landing.step3.desc'),
    },
    {
      step: '04',
      icon: Handshake,
      title: t('landing.step4.title'),
      desc: t('landing.step4.desc'),
    },
  ];

  const farmerBenefits = [
    t('landing.farmer.b1'),
    t('landing.farmer.b2'),
    t('landing.farmer.b3'),
    t('landing.farmer.b4'),
  ];

  const buyerBenefits = [
    t('landing.buyer.b1'),
    t('landing.buyer.b2'),
    t('landing.buyer.b3'),
    t('landing.buyer.b4'),
  ];

  const navLinks = (
    <>
      <a href="#home" aria-current="page" onClick={() => setMenu(false)}>
        {t('nav.home')}
      </a>
      <a
        href="#how-it-works"
        onClick={(e) => {
          e.preventDefault();
          visit('how-it-works');
        }}
      >
        {t('landing.howItWorks')}
      </a>
      <a
        href="#live-mandi-preview"
        onClick={(e) => {
          e.preventDefault();
          visit('live-mandi-preview');
        }}
      >
        {t('landing.liveMandiTitle')}
      </a>
      <a
        href="#explore"
        onClick={(e) => {
          e.preventDefault();
          visit('explore');
        }}
      >
        {t('nav.assistant')}
      </a>
    </>
  );

  const dashboardTarget = isAuthenticated
    ? user?.active_role === 'buyer'
      ? '#buyer-home'
      : '#farmer-home'
    : '#login';

  return (
    <div
      className="ag-home min-h-screen bg-[#FAF8F4] text-[#17281F]"
      id="home"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setMenu(false);
      }}
    >
      {/* Top Navbar */}
      <div className="ag-shell">
        <header className="ag-nav">
          <a className="ag-brand" href="#home" aria-label="AgriPulse AI home">
            <AnimatedLogo size={42} />
            <span>
              AgriPulse <b>AI</b>
            </span>
          </a>
          <nav aria-label="Main" className="ag-links">
            {navLinks}
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSelector compact />
            {isAuthenticated ? (
              <a className="ag-open" href={dashboardTarget}>
                {t('nav.openDashboard')} <ArrowUpRight size={17} />
              </a>
            ) : (
              <a className="ag-open" href="#login">
                {t('auth.signIn')} <ArrowUpRight size={17} />
              </a>
            )}
          </div>
          <button
            aria-label="Toggle navigation"
            className="ag-menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
          {menu && (
            <nav className="ag-pop" aria-label="Mobile">
              {navLinks}
            </nav>
          )}
        </header>

        {/* Marketplace Hero */}
        <section className="relative z-10 py-10 md:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold tracking-wide">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                <span>{t('landing.heroBadge')}</span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#14261C] leading-[1.12]">
                {t('landing.heroTitle')}
              </h1>

              <p className="text-base sm:text-lg text-[#45594E] max-w-2xl leading-relaxed">
                {t('landing.heroSubtitle')}
              </p>

              {/* Two Prominent Role Entry Points */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <a
                  href={isAuthenticated ? '#farmer-home' : '#register?role=farmer'}
                  data-testid="cta-farmer-entry"
                  className="group flex items-start gap-4 p-5 rounded-2xl bg-[#1B4332] text-white shadow-lg shadow-emerald-950/15 hover:bg-[#143325] transition-all border border-emerald-800"
                >
                  <div className="w-11 h-11 rounded-xl bg-emerald-400/20 border border-emerald-300/30 flex items-center justify-center shrink-0">
                    <Sprout className="w-6 h-6 text-emerald-200" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-base">{t('landing.ctaFarmerTitle')}</span>
                      <ArrowRight className="w-4 h-4 text-emerald-200 group-hover:translate-x-1 transition-transform" />
                    </div>
                    <p className="text-xs text-emerald-100/85 mt-1 leading-relaxed">
                      {t('landing.ctaFarmerDesc')}
                    </p>
                  </div>
                </a>

                <a
                  href={isAuthenticated ? '#buyer-home' : '#register?role=buyer'}
                  data-testid="cta-buyer-entry"
                  className="group flex items-start gap-4 p-5 rounded-2xl bg-white text-[#14261C] shadow-md hover:shadow-lg transition-all border-2 border-[#D4E2D8] hover:border-[#2D6A4F]"
                >
                  <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-6 h-6 text-amber-700" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-base">{t('landing.ctaBuyerTitle')}</span>
                      <ArrowRight className="w-4 h-4 text-[#2D6A4F] group-hover:translate-x-1 transition-transform" />
                    </div>
                    <p className="text-xs text-[#54685D] mt-1 leading-relaxed">
                      {t('landing.ctaBuyerDesc')}
                    </p>
                  </div>
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#52665B]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  {t('landing.trust1')}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  {t('landing.trust2')}
                </span>
                <button
                  type="button"
                  onClick={openAssistant}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#1B4332] hover:underline"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  {t('landing.askAiQuick')}
                </button>
              </div>
            </div>

            {/* Right Visual Marketplace Summary Card */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl overflow-hidden border border-[#DCE6DE] bg-white shadow-xl">
                <div className="relative h-56 sm:h-64 overflow-hidden">
                  <img
                    src={farmerHero}
                    alt="Indian farmer with freshly harvested produce"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#10261B]/90 via-[#10261B]/30 to-transparent" />
                  <div className="absolute bottom-4 left-5 right-5 text-white">
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/30 border border-emerald-300/40 text-[11px] font-semibold uppercase tracking-wider">
                      AgriPulse AI · Karnataka
                    </span>
                    <p className="text-lg font-bold mt-1.5 leading-snug">
                      {t('landing.visualCaption')}
                    </p>
                  </div>
                </div>
                <div className="p-5 grid grid-cols-3 gap-3 bg-[#F6FAF7] border-t border-[#E4EDE6]">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6F63]">
                      {t('landing.statRoleLabel')}
                    </div>
                    <div className="text-sm font-bold text-[#14261C] mt-0.5">
                      {t('landing.statRoleValue')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6F63]">
                      {t('landing.statMandiLabel')}
                    </div>
                    <div className="text-sm font-bold text-[#14261C] mt-0.5">
                      AGMARKNET
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6F63]">
                      {t('landing.statLangLabel')}
                    </div>
                    <div className="text-sm font-bold text-[#14261C] mt-0.5">
                      EN · ಕ · हिं
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 4-Step Marketplace Workflow */}
      <section id="how-it-works" className="max-w-6xl mx-auto px-5 py-12">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-700">
            {t('landing.howItWorks')}
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#14261C] mt-2">
            {t('landing.workflowHeading')}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {workflowSteps.map(({ step, icon: Icon, title, desc }) => (
            <div
              key={step}
              className="rounded-2xl bg-white border border-[#DCE6DE] p-5 shadow-sm hover:shadow-md transition-shadow"
            >
              <div className="flex items-center justify-between mb-4">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold text-emerald-700/70">{step}</span>
              </div>
              <h3 className="font-bold text-base text-[#14261C]">{title}</h3>
              <p className="text-xs text-[#54685D] mt-1.5 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Compact Live AGMARKNET Mandi Price Preview */}
      <section id="live-mandi-preview" className="max-w-6xl mx-auto px-5 py-10">
        <div className="rounded-3xl bg-white border border-[#DCE6DE] shadow-sm overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-[#E6EFE8] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-[#F7FBF8]">
            <div>
              <div className="flex items-center gap-2">
                <Store className="w-5 h-5 text-emerald-700" />
                <h2 className="text-xl font-bold text-[#14261C]">{t('landing.liveMandiTitle')}</h2>
              </div>
              <p className="text-xs text-[#54685D] mt-1">
                {t('landing.liveMandiSubtitle')}
                {liveMeta.reportDate ? ` · ${t('landing.latestReport')}: ${liveMeta.reportDate}` : ''}
              </p>
            </div>
            <a
              href={dashboardTarget}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-2 rounded-xl transition-colors self-start sm:self-auto"
            >
              {t('landing.viewFullMandi')} <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="overflow-x-auto">
            {liveMeta.loading ? (
              <div className="p-6 text-center text-sm text-[#54685D]">{t('common.loading')}</div>
            ) : liveRows.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#54685D]">
                {t('landing.liveMandiUnavailable')}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E6EFE8] text-[11px] uppercase tracking-wider text-[#5A6F63] bg-[#FAFDFB]">
                    <th className="py-3 px-5 font-semibold">{t('common.commodity')}</th>
                    <th className="py-3 px-5 font-semibold">{t('common.market')}</th>
                    <th className="py-3 px-5 font-semibold">{t('common.district')}</th>
                    <th className="py-3 px-5 font-semibold text-right">{t('common.modalPrice')}</th>
                    <th className="py-3 px-5 font-semibold text-right">{t('common.reportDate')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF4EF]">
                  {liveRows.map((row, idx) => (
                    <tr key={`${row.commodity}-${row.market}-${idx}`} className="hover:bg-[#F9FCFA]">
                      <td className="py-3 px-5 font-semibold text-[#14261C]">{row.commodity}</td>
                      <td className="py-3 px-5 text-[#3F5448]">{row.market}</td>
                      <td className="py-3 px-5 text-[#5A6F63]">{row.district || 'Karnataka'}</td>
                      <td className="py-3 px-5 text-right font-bold text-emerald-800">
                        ₹{Number(row.modal_price).toLocaleString('en-IN')} / q
                      </td>
                      <td className="py-3 px-5 text-right text-xs text-[#5A6F63]">
                        {row.report_date}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>

      {/* Farmer & Buyer Benefits + Market Intelligence */}
      <section className="max-w-6xl mx-auto px-5 py-10">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-3xl bg-white border border-[#DCE6DE] p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
                <Sprout className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-lg text-[#14261C]">{t('landing.forFarmersTitle')}</h3>
                <p className="text-xs text-[#54685D]">{t('landing.forFarmersSub')}</p>
              </div>
            </div>
            <ul className="space-y-2.5 text-sm text-[#31453A]">
              {farmerBenefits.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl bg-white border border-[#DCE6DE] p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-lg text-[#14261C]">{t('landing.forBuyersTitle')}</h3>
                <p className="text-xs text-[#54685D]">{t('landing.forBuyersSub')}</p>
              </div>
            </div>
            <ul className="space-y-2.5 text-sm text-[#31453A]">
              {buyerBenefits.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Market Intelligence Callout */}
        <div className="mt-6 rounded-2xl bg-[#142E21] text-white p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-400/20 border border-emerald-300/30 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <h3 className="font-bold text-base flex items-center gap-2">
                {t('landing.intelTitle')}
                <Scale className="w-4 h-4 text-emerald-300" />
              </h3>
              <p className="text-xs text-emerald-100/80 mt-1 max-w-2xl">
                {t('landing.intelDesc')}
              </p>
            </div>
          </div>
          <a
            href={dashboardTarget}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0E2419] font-bold text-xs shrink-0 transition-colors"
          >
            {t('nav.openDashboard')} <ArrowRight className="w-4 h-4" />
          </a>
        </div>
      </section>

      {/* Multilingual AI Assistant Showcase */}
      <AiAssistantShowcase />

      <footer className="ag-end">
        <span>AgriPulse AI · {t('landing.footerTag')}</span>
        <button
          onClick={() =>
            window.scrollTo({
              top: 0,
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth',
            })
          }
        >
          {t('nav.backToTop')}
        </button>
      </footer>
    </div>
  );
}
