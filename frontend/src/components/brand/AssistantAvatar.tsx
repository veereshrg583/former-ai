import React from 'react';
import { AnimatedLogo } from '@/components/brand/AnimatedLogo';
import { AgriPulseMark } from '@/components/brand/BrandLogo';
import { cn } from '@/lib/utils';

interface AssistantAvatarProps {
  size?: number;
  thinking?: boolean;
  className?: string;
}

export const AssistantAvatar: React.FC<AssistantAvatarProps> = ({
  size = 28,
  thinking = false,
  className,
}) => {
  return (
    <div
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full shadow-xs ring-1 ring-[#FFE2AD]/80',
        className
      )}
    >
      {thinking ? (
        <AnimatedLogo size={size} state="thinking" />
      ) : (
        <AgriPulseMark size={size} />
      )}
    </div>
  );
};
