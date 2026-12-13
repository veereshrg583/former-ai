import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AssistantAvatar } from '@/components/brand/AssistantAvatar';

export const ThinkingIndicator: React.FC = () => {
  const prefersReduced = useReducedMotion();

  return (
    <div className="flex items-center gap-2.5 px-1 py-1.5">
      <AssistantAvatar size={28} thinking />
      <div className="glass-light inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-medium text-[#174D35]">
        <span>Analyzing market context</span>
        <span className="inline-flex gap-1" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className="h-1.5 w-1.5 rounded-full bg-[#F4A340]"
              animate={
                prefersReduced
                  ? undefined
                  : { opacity: [0.3, 1, 0.3], y: [0, -3, 0] }
              }
              transition={{
                duration: 0.9,
                delay: i * 0.16,
                repeat: Infinity,
              }}
            />
          ))}
        </span>
      </div>
    </div>
  );
};
