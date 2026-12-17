import React from 'react';
import type { BadgeTone } from '@/domain/workflows';

const TONE_CLASSES: Record<BadgeTone, string> = {
  gray: 'bg-[#8E8E93]/15 text-[#48484A] border-[#8E8E93]/20',
  blue: 'bg-[#007AFF]/12 text-[#0062CC] border-[#007AFF]/20',
  amber: 'bg-[#FF9500]/15 text-[#B25E00] border-[#FF9500]/25',
  green: 'bg-[#34C759]/15 text-[#1E7E34] border-[#34C759]/25',
  red: 'bg-[#FF3B30]/12 text-[#C92A22] border-[#FF3B30]/20',
  purple: 'bg-[#AF52DE]/15 text-[#7C2CA8] border-[#AF52DE]/20',
};

interface StatusBadgeProps {
  label: string;
  tone: BadgeTone;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, tone }) => {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
};
