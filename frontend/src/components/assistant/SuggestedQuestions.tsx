import React from 'react';
import { Sparkles } from 'lucide-react';
import { NavPageId } from '@/types/market';

const PAGE_SUGGESTIONS: Record<NavPageId, string[]> = {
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
  const suggestions = PAGE_SUGGESTIONS[activePage] ?? PAGE_SUGGESTIONS.overview;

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
