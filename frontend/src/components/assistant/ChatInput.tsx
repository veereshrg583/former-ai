import React, { useState } from 'react';
import { Send, Square } from 'lucide-react';

interface ChatInputProps {
  onSend: (text: string) => void;
  onStop: () => void;
  isThinking: boolean;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  onSend,
  onStop,
  isThinking,
}) => {
  const [value, setValue] = useState('');

  const handleSubmit = () => {
    if (!value.trim() || isThinking) return;
    onSend(value);
    setValue('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="border-t border-[#192C22]/8 bg-white/70 p-3 backdrop-blur-md">
      <div className="flex items-end gap-2 rounded-2xl border border-[#192C22]/12 bg-white/90 px-3 py-2 shadow-2xs focus-within:border-[#174D35]">
        <label htmlFor="agripulse-chat-input" className="sr-only">
          Ask AgriPulse Assistant
        </label>
        <textarea
          id="agripulse-chat-input"
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about crop prices, forecast, or navigation..."
          className="max-h-24 flex-1 resize-none bg-transparent text-xs text-[#192C22] placeholder:text-[#65756B] focus:outline-none"
        />

        {isThinking ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop generation"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#DC5B52] text-white shadow-xs hover:opacity-90"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!value.trim()}
            aria-label="Send message"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#174D35] text-white shadow-xs hover:bg-[#103D29] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5 text-[#FFE2AD]" />
          </button>
        )}
      </div>
      <p className="mt-1.5 text-center text-[10px] text-[#65756B]">
        Enter to send · Shift+Enter for new line · Market Data &amp; RAG Grounded
      </p>
    </div>
  );
};
