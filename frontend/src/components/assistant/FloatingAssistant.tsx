import React, { useEffect, useState } from 'react';
import { AssistantWindow } from '@/components/assistant/AssistantWindow';
import { DraggableLauncher } from '@/components/assistant/DraggableLauncher';
import { useAssistantContext } from '@/context/AssistantContext';
import { useDraggable } from '@/hooks/useDraggable';

export const FloatingAssistant: React.FC = () => {
  const {
    isOpen,
    setIsOpen,
    isMinimized,
    setIsMinimized,
    isThinking,
  } = useAssistantContext();

  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const launcherSize = isMobile ? 68 : 84;

  const { position, setPosition, resetPosition, moveBy } = useDraggable({
    storageKey: 'agripulse_assistant_pos_v1',
    elementSize: launcherSize,
    margin: 16,
    bottomSafeClearance: 108,
  });

  const handleToggleOpen = () => {
    if (isMinimized) {
      setIsMinimized(false);
      setIsOpen(true);
    } else {
      setIsOpen((o) => !o);
    }
  };

  return (
    <>
      <DraggableLauncher
        position={position}
        size={launcherSize}
        isOpen={isOpen && !isMinimized}
        isThinking={isThinking}
        onUpdatePosition={setPosition}
        onMoveBy={moveBy}
        onToggleOpen={handleToggleOpen}
      />
      <AssistantWindow
        launcherPosition={position}
        launcherSize={launcherSize}
        onResetPosition={resetPosition}
      />
    </>
  );
};
