import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => {
  return (
    <div className="mac-surface flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5F5F7] text-[#6E6E73]">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[#1D1D1F]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[#6E6E73]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};
