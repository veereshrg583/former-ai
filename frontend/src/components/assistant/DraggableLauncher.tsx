import React, { useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AgriBot } from './AgriBot';
import { Position } from '@/hooks/useDraggable';

interface DraggableLauncherProps {
  position: Position;
  size: number;
  isOpen: boolean;
  isThinking: boolean;
  onUpdatePosition: (pos: Position) => void;
  onMoveBy: (dx: number, dy: number) => void;
  onToggleOpen: () => void;
}

export const DraggableLauncher: React.FC<DraggableLauncherProps> = ({
  position,
  size,
  isOpen,
  isThinking,
  onUpdatePosition,
  onMoveBy,
  onToggleOpen,
}) => {
  const prefersReduced = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const hasDraggedRef = useRef(false);
  const dragStartPosRef = useRef<Position>(position);

  const logoState = isThinking
    ? 'thinking'
    : isDragging
      ? 'dragging'
      : isHovered
        ? 'hover'
        : 'idle';

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 32 : 16;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onMoveBy(-step, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onMoveBy(step, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      onMoveBy(0, -step);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      onMoveBy(0, step);
    }
  };

  return (
    <motion.div
      drag
      dragMomentum={false}
      dragElastic={0}
      onDragStart={() => {
        hasDraggedRef.current = true;
        setIsDragging(true);
        dragStartPosRef.current = position;
      }}
      onDragEnd={(_, info) => {
        setIsDragging(false);
        onUpdatePosition({
          x: dragStartPosRef.current.x + info.offset.x,
          y: dragStartPosRef.current.y + info.offset.y,
        });
        window.setTimeout(() => {
          hasDraggedRef.current = false;
        }, 80);
      }}
      animate={{ x: position.x, y: position.y }}
      transition={
        isDragging || prefersReduced
          ? { duration: 0 }
          : { type: 'spring', stiffness: 360, damping: 30 }
      }
      style={{ width: size, height: size }}
      className="fixed top-0 left-0 z-50 touch-none select-none"
    >
      <AnimatePresence>
        {isHovered && !isDragging && !isOpen && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 6, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: 4 }}
            transition={{ duration: 0.16 }}
            style={{ ...(position.y < 50 ? { top: size + 6 } : { bottom: size + 6 }), ...(position.x < 130 ? { left: 0 } : { right: 0 }) }}
            className="glass-dark-green pointer-events-none absolute whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold text-white shadow-lg"
          >
            Ask AgriPulse AI
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        aria-label={
          isOpen
            ? 'Close AgriPulse Assistant (drag or use arrow keys to move)'
            : 'Ask AgriPulse AI (drag or use arrow keys to move)'
        }
        aria-expanded={isOpen}
        onClick={() => {
          if (hasDraggedRef.current) return;
          onToggleOpen();
        }}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        whileHover={prefersReduced ? undefined : { scale: 1.08, y: -2 }}
        whileTap={prefersReduced ? undefined : { scale: 0.95 }}
        className="relative flex h-full w-full cursor-grab items-center justify-center rounded-full border-0 bg-transparent p-0 active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#174D35]"
      >
        <AgriBot size={size} state={logoState} />
      </motion.button>
    </motion.div>
  );
};
