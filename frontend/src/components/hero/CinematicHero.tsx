import React, { useEffect } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { ArrowRight, MapPin, Scale, Sparkles, TrendingUp } from 'lucide-react';
import onionHero from '@/assets/onion-hero.jpg';
import tomatoHero from '@/assets/tomato-hero.jpg';
import { CropGraphic } from '@/components/illustrations/AgriculturalGraphics';
import { AnimatedCounter } from '@/components/motion/MotionPrimitives';
import { GlassBadge, GlassButton, GlassCard } from '@/components/ui/glass';
import { Commodity, Market, NavPageId, SupplyStatus } from '@/types/market';
import { formatINR } from '@/utils/formatters';

interface CinematicHeroProps {
  commodity: Commodity;
  market: Market;
  modalPrice: number;
  predictedSevenDayPrice: number;
  marketStatus: SupplyStatus;
  onNavigate: (page: NavPageId) => void;
}

const EASE_SMOOTH: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const CinematicHero: React.FC<CinematicHeroProps> = ({
  commodity,
  market,
  modalPrice,
  predictedSevenDayPrice,
  marketStatus,
  onNavigate,
}) => {
  const prefersReduced = useReducedMotion();

  // Preload crop photography to prevent flashes on switch
  useEffect(() => {
    const img1 = new Image();
    img1.src = tomatoHero;
    const img2 = new Image();
    img2.src = onionHero;
  }, []);

  // Mouse-based parallax without React state updates
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const springX = useSpring(rawX, { stiffness: 120, damping: 24 });
  const springY = useSpring(rawY, { stiffness: 120, damping: 24 });
  const bgX = useTransform(springX, [-1, 1], [-8, 8]);
  const bgY = useTransform(springY, [-1, 1], [-6, 6]);
  const fgX = useTransform(springX, [-1, 1], [4, -4]);
  const fgY = useTransform(springY, [-1, 1], [3, -3]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (prefersReduced || window.innerWidth < 1024) return;
    const rect = e.currentTarget.getBoundingClientRect();
    rawX.set(((e.clientX - rect.left) / rect.width) * 2 - 1);
    rawY.set(((e.clientY - rect.top) / rect.height) * 2 - 1);
  };

  const handleMouseLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  const outlookPct =
    modalPrice > 0
      ? ((predictedSevenDayPrice - modalPrice) / modalPrice) * 100
      : 0;

  const heroImage = commodity === 'Tomato' ? tomatoHero : onionHero;

  return (
    <motion.section
      aria-label="AgriPulse AI market overview hero"
      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: EASE_SMOOTH }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative min-h-[340px] w-full overflow-hidden rounded-[28px] border border-white/75 bg-[#FFF8ED] shadow-[0_14px_40px_rgba(23,77,53,0.08)] sm:rounded-[34px] lg:min-h-[330px]"
    >
      {/* Layer 1: Full-width Continuous Agricultural Photography */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={commodity}
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
            transition={{ duration: 0.5, ease: EASE_SMOOTH }}
            style={prefersReduced ? undefined : { x: bgX, y: bgY }}
            className="h-full w-full"
          >
            <motion.img
              src={heroImage}
              alt={
                commodity === 'Tomato'
                  ? 'Fresh ripe red tomatoes on sunlit green vines'
                  : 'Freshly harvested purple onions in warm morning light'
              }
              animate={
                prefersReduced ? undefined : { scale: [1, 1.035, 1] }
              }
              transition={{
                duration: 22,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="h-full w-full object-cover object-[75%_45%] md:object-[82%_50%]"
            />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Layer 2: Warm Sunrise Atmospheric Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-[28%] h-72 w-72 rounded-full bg-[#FFE2AD]/55 blur-3xl"
      />

      {/* Layer 3: Layered Cream Gradient Mask (no straight vertical boundary) */}
      <div
        aria-hidden="true"
        className="hero-cream-fade-mobile md:hero-cream-fade-desktop pointer-events-none absolute inset-0"
      />

      {/* Layer 4: Subtle Floating Sunlight Particles */}
      {!prefersReduced && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden md:block"
        >
          {[
            { left: '54%', top: '22%', delay: 0 },
            { left: '68%', top: '16%', delay: 1.2 },
            { left: '84%', top: '34%', delay: 0.6 },
            { left: '62%', top: '62%', delay: 1.9 },
          ].map((dot, i) => (
            <motion.span
              key={i}
              style={{ left: dot.left, top: dot.top }}
              animate={{ y: [-5, 5, -5], opacity: [0.35, 0.85, 0.35] }}
              transition={{
                duration: 5.5 + i,
                delay: dot.delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="absolute h-1.5 w-1.5 rounded-full bg-[#FFE2AD] shadow-[0_0_8px_rgba(244,163,64,0.8)]"
            />
          ))}
        </div>
      )}

      {/* Layer 5 & 6: Hero Content + Floating Glass Information Cards */}
      <div className="relative z-10 flex h-full min-h-[340px] flex-col justify-between gap-6 p-5 sm:p-8 lg:min-h-[330px] lg:flex-row lg:items-end lg:justify-between">
        {/* Left: Typography & Glass Action Buttons */}
        <div className="max-w-xl self-start lg:self-center">
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08, ease: EASE_SMOOTH }}
          >
            <GlassBadge variant="warm" className="text-[#B87520]">
              <Sparkles className="h-3 w-3 text-[#F4A340]" />
              Agricultural Market Intelligence
            </GlassBadge>
          </motion.div>

          <motion.p
            initial={prefersReduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.14, ease: EASE_SMOOTH }}
            className="mt-3 text-sm font-medium text-[#65756B]"
          >
            Good morning,
          </motion.p>

          <motion.h2
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.2, ease: EASE_SMOOTH }}
            className="mt-0.5 font-bold tracking-tight text-[#192C22] leading-[1.15]"
            style={{ fontSize: 'clamp(1.55rem, 2.6vw, 2.35rem)' }}
          >
            Welcome to{' '}
            <span className="text-[#174D35]">AgriPulse</span>{' '}
            <span className="text-[#658000]">AI</span>
          </motion.h2>

          <motion.p
            initial={prefersReduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.26, ease: EASE_SMOOTH }}
            className="mt-2 max-w-md text-sm text-[#192C22]/80"
          >
            Your agricultural market intelligence at a glance.
          </motion.p>

          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.32, ease: EASE_SMOOTH }}
            className="mt-5 flex flex-wrap items-center gap-3"
          >
            <GlassButton
              variant="dark-green"
              onClick={() => onNavigate('price-forecasting')}
              className="group"
            >
              <span>Explore Forecast</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#FFE2AD] transition-transform group-hover:translate-x-1" />
            </GlassButton>

            <GlassButton
              variant="light"
              onClick={() => onNavigate('market-recommendation')}
              className="text-[#192C22]"
            >
              <MapPin className="h-3.5 w-3.5 text-[#B87520]" />
              <span>Compare Markets</span>
            </GlassButton>
          </motion.div>
        </div>

        {/* Right: Three Floating Glass Information Cards */}
        <motion.div
          style={prefersReduced ? undefined : { x: fgX, y: fgY }}
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:flex lg:flex-wrap lg:justify-end lg:gap-3"
        >
          {/* Card 1: Current Crop */}
          <GlassCard
            index={0}
            variant="light"
            onClick={() => onNavigate('price-forecasting')}
            className="flex items-center gap-3 px-3.5 py-2.5 sm:min-w-[168px]"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF8ED]/85 shadow-2xs ring-1 ring-white/80">
              <CropGraphic commodity={commodity} className="h-7 w-7" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[10px] font-bold tracking-wider text-[#65756B] uppercase">
                {commodity} · {market}
              </div>
              <div className="mt-0.5 text-sm font-bold text-[#192C22] tabular-nums">
                <AnimatedCounter
                  value={modalPrice}
                  format={(n) => `${formatINR(n)} / q`}
                />
              </div>
            </div>
          </GlassCard>

          {/* Card 2: Market Outlook */}
          <GlassCard
            index={1}
            variant="light"
            onClick={() => onNavigate('price-forecasting')}
            className="flex items-center gap-3 px-3.5 py-2.5 sm:min-w-[148px]"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#EEF7F1]/90 text-[#247A4B] ring-1 ring-white/80">
              <TrendingUp className="h-4.5 w-4.5" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-wider text-[#65756B] uppercase">
                7-Day Outlook
              </div>
              <div className="mt-0.5 text-sm font-bold text-[#174D35] tabular-nums">
                {outlookPct >= 0 ? '+' : ''}
                {outlookPct.toFixed(2)}%
              </div>
            </div>
          </GlassCard>

          {/* Card 3: Market Status */}
          <GlassCard
            index={2}
            variant="light"
            onClick={() => onNavigate('supply-demand')}
            className="flex items-center gap-3 px-3.5 py-2.5 sm:min-w-[148px]"
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ring-1 ring-white/80 ${
                marketStatus === 'Shortage'
                  ? 'bg-[#FEF1F0]/90 text-[#DC5B52]'
                  : marketStatus === 'Surplus'
                    ? 'bg-[#FFF8ED]/90 text-[#B87520]'
                    : 'bg-[#EEF7F1]/90 text-[#174D35]'
              }`}
            >
              <Scale className="h-4.5 w-4.5" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-wider text-[#65756B] uppercase">
                Market Status
              </div>
              <div className="mt-0.5 text-sm font-bold text-[#192C22]">
                {marketStatus}
              </div>
            </div>
          </GlassCard>
        </motion.div>
      </div>
    </motion.section>
  );
};
