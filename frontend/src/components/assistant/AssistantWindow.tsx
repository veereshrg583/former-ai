import React, { useEffect, useRef } from 'react';
import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
} from 'framer-motion';
import { AssistantHeader } from '@/components/assistant/AssistantHeader';
import { ChatInput } from '@/components/assistant/ChatInput';
import { ChatMessage } from '@/components/assistant/ChatMessage';
import { SuggestedQuestions } from '@/components/assistant/SuggestedQuestions';
import { ThinkingIndicator } from '@/components/assistant/ThinkingIndicator';
import { AssistantAvatar } from '@/components/brand/AssistantAvatar';
import { useAssistantContext } from '@/context/AssistantContext';
import { useAssistant } from '@/hooks/useAssistant';
import { Position } from '@/hooks/useDraggable';

interface AssistantWindowProps {
  launcherPosition: Position;
  launcherSize: number;
  onResetPosition: () => void;
}

export const AssistantWindow: React.FC<AssistantWindowProps> = ({
  launcherPosition,
  launcherSize,
  onResetPosition,
}) => {
  const prefersReduced = useReducedMotion();
  const dragControls = useDragControls();
  const scrollRef = useRef<HTMLDivElement>(null);

  const {
    dashboard,
    isOpen,
    setIsOpen,
    isExpanded,
    setIsExpanded,
    isMinimized,
    setIsMinimized,
    language,
    setLanguage,
    clearConversation,
  } = useAssistantContext();

  const {
    messages,
    isThinking,
    geminiStatus,
    sendMessage,
    stopGeneration,
    retryLast,
  } = useAssistant();

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isThinking, isOpen]);

  const width = isExpanded ? 440 : 396;
  const maxHeight =
    typeof window !== 'undefined'
      ? Math.min(620, Math.max(400, window.innerHeight - 40))
      : 580;

  // Choose available side near launcher on desktop
  const computeDesktopCoords = () => {
    if (typeof window === 'undefined') return { left: 24, top: 24 };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 14;

    const placeLeft = launcherPosition.x + launcherSize / 2 > vw / 2;
    let left = placeLeft
      ? launcherPosition.x - width - gap
      : launcherPosition.x + launcherSize + gap;
    left = Math.max(16, Math.min(left, vw - width - 16));

    let top = launcherPosition.y + launcherSize - maxHeight;
    top = Math.max(16, Math.min(top, vh - maxHeight - 16));

    return { left, top };
  };

  const coords = computeDesktopCoords();
  const lastAssistantId = [...messages]
    .reverse()
    .find((m) => m.role === 'assistant')?.id;

  return (
    <AnimatePresence>
      {isOpen && !isMinimized && (
        <motion.section
          aria-label="AgriPulse Assistant chat window"
          drag={typeof window !== 'undefined' && window.innerWidth >= 640}
          dragControls={dragControls}
          dragListener={false}
          dragMomentum={false}
          dragElastic={0}
          initial={
            prefersReduced ? false : { opacity: 0, scale: 0.94, y: 14 }
          }
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={
            prefersReduced ? undefined : { opacity: 0, scale: 0.95, y: 12 }
          }
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          style={{
            ...(typeof window !== 'undefined' && window.innerWidth >= 640
              ? {
                  width,
                  height: maxHeight,
                  left: coords.left,
                  top: coords.top,
                }
              : {}),
          }}
          className="glass-warm fixed inset-x-2 bottom-2 top-16 z-50 flex flex-col overflow-hidden rounded-[28px] shadow-[0_22px_60px_rgba(23,77,53,0.22)] sm:inset-auto"
        >
          <AssistantHeader
            geminiStatus={geminiStatus}
            isThinking={isThinking}
            isExpanded={isExpanded}
            language={language}
            onChangeLanguage={setLanguage}
            onNewChat={clearConversation}
            onToggleExpand={() => setIsExpanded((e) => !e)}
            onMinimize={() => setIsMinimized(true)}
            onClose={() => setIsOpen(false)}
            onResetPosition={onResetPosition}
            onPointerDownDrag={(e) => dragControls.start(e)}
          />

          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto px-3.5 py-4"
          >
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-2xl border border-white/80 bg-white/80 p-3.5 shadow-2xs">
                  <AssistantAvatar size={32} />
                  <div className="text-xs leading-relaxed text-[#192C22]">
                    <p className="font-bold text-[#174D35]">
                      Namaskara! I&apos;m AgriPulse Assistant.
                    </p>
                    <p className="mt-1 text-[#65756B]">
                      I can explain your current{' '}
                      <strong className="text-[#192C22]">
                        {dashboard.commodity}
                      </strong>{' '}
                      market in{' '}
                      <strong className="text-[#192C22]">
                        {dashboard.market}
                      </strong>
                      , run deterministic calculations, retrieve agricultural
                      knowledge, or help you navigate pages in English, ಕನ್ನಡ,
                      हिंदी, or Hinglish.
                    </p>
                  </div>
                </div>

                <SuggestedQuestions
                  activePage={dashboard.activePage}
                  onSelect={(q) => void sendMessage(q)}
                />
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <ChatMessage
                    key={msg.id}
                    message={msg}
                    isLastAssistant={msg.id === lastAssistantId}
                    onRetry={retryLast}
                  />
                ))}
                {isThinking && <ThinkingIndicator />}
              </>
            )}
          </div>

          <ChatInput
            onSend={(t) => void sendMessage(t)}
            onStop={stopGeneration}
            isThinking={isThinking}
          />
        </motion.section>
      )}
    </AnimatePresence>
  );
};
