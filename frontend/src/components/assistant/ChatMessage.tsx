import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Copy, Navigation, RotateCcw } from 'lucide-react';
import { SourceCitation } from '@/components/assistant/SourceCitation';
import { AssistantAvatar } from '@/components/brand/AssistantAvatar';
import { ChatMessageItem } from '@/context/AssistantContext';

interface ChatMessageProps {
  message: ChatMessageItem;
  isLastAssistant: boolean;
  onRetry?: () => void;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      const inner = part.slice(2, -2);
      const isPrice = inner.includes('₹');
      return (
        <strong
          key={idx}
          className={
            isPrice
              ? 'rounded bg-[#FFF8ED] px-1 font-bold text-[#174D35] tabular-nums'
              : 'font-semibold text-[#192C22]'
          }
        >
          {inner}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-[#192C22]/8 px-1 py-0.5 text-[11px] font-medium text-[#174D35]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderFormattedBody(content: string): React.ReactNode {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Simple Markdown table support
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      lines[i + 1].includes('---')
    ) {
      const headerCells = line
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      const bodyRows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(
          lines[i]
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean)
        );
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-xl border border-[#192C22]/10">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead className="bg-[#F5F8F5] font-semibold text-[#192C22]">
              <tr>
                {headerCells.map((h, hi) => (
                  <th key={hi} className="px-2.5 py-1.5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#192C22]/8 bg-white/80">
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 tabular-nums">
                      {renderInlineFormatting(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      blocks.push(
        <div key={`li-${i}`} className="flex items-start gap-1.5 pl-1">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#247A4B]" />
          <span>{renderInlineFormatting(line.trim().slice(2))}</span>
        </div>
      );
      i++;
      continue;
    }

    if (line.trim() === '') {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
      i++;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInlineFormatting(line)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1 text-xs text-[#192C22]">{blocks}</div>;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  isLastAssistant,
  onRetry,
}) => {
  const prefersReduced = useReducedMotion();
  const [copied, setCopied] = useState(false);

  const isUser = message.role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (isUser) {
    return (
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex justify-end"
      >
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-gradient-to-br from-[#174D35] to-[#103D29] px-3.5 py-2.5 text-xs leading-relaxed text-white shadow-sm">
          {message.content}
        </div>
      </motion.div>
    );
  }

  if (!message.content) return null;

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-start gap-2.5"
    >
      <AssistantAvatar size={28} className="mt-0.5" />
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-white/80 bg-white/85 px-3.5 py-3 shadow-xs backdrop-blur-md">
        {message.dataBadge && (
          <div className="mb-1.5 inline-flex items-center rounded-full bg-[#FFF8ED] px-2 py-0.5 text-[10px] font-semibold text-[#B87520]">
            {message.dataBadge}
          </div>
        )}

        {message.actionsExecuted && message.actionsExecuted.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1">
            {message.actionsExecuted.map((act, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-full bg-[#EEF7F1] px-2 py-0.5 text-[10px] font-semibold text-[#174D35]"
              >
                <Navigation className="h-2.5 w-2.5" />
                {act}
              </span>
            ))}
          </div>
        )}

        {renderFormattedBody(message.content)}

        {message.citations && <SourceCitation citations={message.citations} />}

        <div className="mt-2.5 flex items-center justify-between border-t border-[#192C22]/6 pt-2 text-[10px] text-[#65756B]">
          <span>{message.createdAt}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy response"
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 hover:bg-[#F5F8F5] hover:text-[#192C22]"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-[#247A4B]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
            {isLastAssistant && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                aria-label="Retry response"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 hover:bg-[#F5F8F5] hover:text-[#192C22]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};
