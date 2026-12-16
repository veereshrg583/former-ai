import React from 'react';
import { Sparkles } from 'lucide-react';
import { NavPageId } from '@/types/market';

const FARMER_SUGGESTIONS: string[] = [
  'Where can I sell my tomatoes?',
  "What is today's latest reported onion price?",
  'How much will I receive after transport costs?',
  'How do I create a selling request?',
  'How can I compare buyer offers?',
];

const BUYER_SUGGESTIONS: string[] = [
  'Where can I purchase tomatoes at a lower price?',
  'What is the latest reported onion price?',
  'How many kilograms can I buy within ₹1,000?',
  'Which mandi has the lowest reported vegetable prices?',
  'How do I find nearby farmers?',
  'How can I compare two farmer offers?',
  'How do transportation costs affect my purchase?',
];

const PAGE_SUGGESTIONS: Partial<Record<NavPageId, string[]>> = {
  'buyer-home': BUYER_SUGGESTIONS,
  'my-requests': BUYER_SUGGESTIONS,
  'browse-produce': BUYER_SUGGESTIONS,
  'sell-requests': BUYER_SUGGESTIONS,
  'price-intelligence': BUYER_SUGGESTIONS,
  'farmer-home': FARMER_SUGGESTIONS,
  'sell-produce': FARMER_SUGGESTIONS,
  'my-listings': FARMER_SUGGESTIONS,
  'buy-requests': FARMER_SUGGESTIONS,
  offers: FARMER_SUGGESTIONS,
  deals: FARMER_SUGGESTIONS,
  overview: [
    'Explain my dashboard',
    "Show today's available market data",
    'Compare tomato and onion prices',
  ],
  'data-management': [
    'Explain my uploaded dataset',
    'Find missing values',
    'Identify duplicate records',
  ],
  'price-forecasting': [
    'Explain the next seven days',
    'Why might the price change?',
    'How reliable is this forecast?',
  ],
  'supply-demand': [
    'Why is there a surplus?',
    'Explain net market requirement',
    'Calculate the mismatch percentage',
  ],
  'market-recommendation': [
    'Which market gives higher net revenue?',
    'Explain transport expenses',
    'Compare all selected markets',
  ],
  'what-if': [
    'What happens if arrivals increase by 30%?',
    'What happens if demand increases by 20%?',
    'Explain my current simulation',
  ],
};

export const SuggestedQuestions: React.FC<{
  activePage: NavPageId;
  onSelect: (question: string) => void;
}> = ({ activePage, onSelect }) => {
  const suggestions = PAGE_SUGGESTIONS[activePage] ?? PAGE_SUGGESTIONS.overview ?? [];

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[#65756B] uppercase">
        <Sparkles className="h-3.5 w-3.5 text-[#F4A340]" />
        Suggested for this page
      </div>
      <div className="flex flex-wrap gap-1.5">
        {suggestions.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onSelect(q)}
            className="cursor-pointer rounded-full border border-[#174D35]/15 bg-white/80 px-3 py-1.5 text-left text-xs font-medium text-[#174D35] shadow-2xs transition-colors hover:border-[#174D35]/40 hover:bg-[#EEF7F1]"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
};
