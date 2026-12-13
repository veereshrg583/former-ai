import React from 'react';
import {
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { AgriBot } from './AgriBot';
import {
  AssistantLanguage,
  GeminiConnectionStatus,
} from '@/context/AssistantContext';

interface AssistantHeaderProps {
  geminiStatus: GeminiConnectionStatus;
  isThinking: boolean;
  isExpanded: boolean;
  language: AssistantLanguage;
  onChangeLanguage: (lang: AssistantLanguage) => void;
  onNewChat: () => void;
  onToggleExpand: () => void;
  onMinimize: () => void;
  onClose: () => void;
  onResetPosition: () => void;
  onPointerDownDrag?: (e: React.PointerEvent) => void;
}

export const AssistantHeader: React.FC<AssistantHeaderProps> = ({
  geminiStatus,
  isThinking,
  isExpanded,
  language,
  onChangeLanguage,
  onNewChat,
  onToggleExpand,
  onMinimize,
  onClose,
  onResetPosition,
  onPointerDownDrag,
}) => {
  const statusLabel =
    geminiStatus === 'connected'
      ? 'Gemini + RAG Active'
      : geminiStatus === 'not_configured'
        ? 'Local tools'
        : geminiStatus === 'checking'
          ? 'Checking AI...'
          : 'Backend Offline';

  const statusDot =
    geminiStatus === 'connected'
      ? 'bg-[#63B77A]'
      : geminiStatus === 'checking'
        ? 'bg-[#F4A340]'
        : 'bg-[#DC5B52]';

  return (
    <div
      onPointerDown={onPointerDownDrag}
      className="flex cursor-grab items-center justify-between gap-2 border-b border-[#192C22]/8 bg-white/75 px-3.5 py-3 backdrop-blur-md active:cursor-grabbing"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <AgriBot compact size={38} state={isThinking ? 'thinking' : 'idle'} />
        <div className="min-w-0">
          <div className="truncate text-xs font-bold text-[#192C22]">
            AgriPulse Assistant
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-medium text-[#65756B]">
            <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
            <span className="truncate">{statusLabel}</span>
          </div>
        </div>
      </div>

      <div
        className="flex items-center gap-1"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <label htmlFor="assistant-lang" className="sr-only">
          Assistant language
        </label>
        <select
          id="assistant-lang"
          value={language}
          onChange={(e) =>
            onChangeLanguage(e.target.value as AssistantLanguage)
          }
          title="Response language"
          className="h-7 cursor-pointer rounded-full border border-[#192C22]/12 bg-[#FFF8ED] px-2 text-[10px] font-semibold text-[#192C22] focus:border-[#174D35] focus:outline-none"
        >
          <option value="auto">Auto</option>
          <option value="en">English</option>
          <option value="kn">ಕನ್ನಡ</option>
          <option value="hi">हिंदी</option>
          <option value="hinglish">Hinglish</option>
        </select>

        <button
          type="button"
          onClick={onNewChat}
          title="New conversation"
          aria-label="New conversation"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#65756B] hover:bg-[#F5F8F5] hover:text-[#174D35]"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onResetPosition}
          title="Reset launcher position"
          aria-label="Reset launcher position"
          className="hidden h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#65756B] hover:bg-[#F5F8F5] hover:text-[#174D35] sm:flex"
        >
          <RotateCcw className="h-3 w-3" />
        </button>

        <button
          type="button"
          onClick={onToggleExpand}
          title={isExpanded ? 'Restore size' : 'Expand window'}
          aria-label={isExpanded ? 'Restore size' : 'Expand window'}
          className="hidden h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#65756B] hover:bg-[#F5F8F5] hover:text-[#174D35] sm:flex"
        >
          {isExpanded ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onMinimize}
          title="Minimize assistant"
          aria-label="Minimize assistant"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#65756B] hover:bg-[#F5F8F5] hover:text-[#174D35]"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onClose}
          title="Close assistant"
          aria-label="Close assistant"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#65756B] hover:bg-[#FEF1F0] hover:text-[#DC5B52]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
