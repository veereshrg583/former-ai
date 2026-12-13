import React from 'react';
import { BookOpen } from 'lucide-react';
import { SourceCitationItem } from '@/context/AssistantContext';

export const SourceCitation: React.FC<{ citations: SourceCitationItem[] }> = ({
  citations,
}) => {
  if (!citations || citations.length === 0) return null;

  return (
    <div className="mt-2.5 space-y-1.5 border-t border-[#192C22]/10 pt-2">
      <div className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-[#65756B] uppercase">
        <BookOpen className="h-3 w-3 text-[#B87520]" />
        Sources &amp; Data Transparency
      </div>
      <div className="flex flex-wrap gap-1.5">
        {citations.map((c, idx) => (
          <div
            key={`${c.title}-${idx}`}
            className="rounded-xl border border-[#FFE2AD] bg-[#FFF8ED]/90 px-2.5 py-1 text-[10px] text-[#192C22]"
          >
            <span className="font-semibold">{c.title}</span>
            {c.market ? ` · ${c.market}` : ''}
            {c.date ? ` · ${c.date}` : ''}
            <span className="ml-1 rounded bg-[#FFE2AD]/70 px-1 py-0.2 font-semibold text-[#B87520]">
              {c.dataType}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
