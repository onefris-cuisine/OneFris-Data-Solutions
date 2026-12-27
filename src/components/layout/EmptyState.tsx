import React from 'react';

interface EmptyStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  primaryAction,
  secondaryAction,
}) => {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-6 py-14 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-[#F4F6F8] dark:bg-[#16273A] text-[#10243A] dark:text-slate-200">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="font-display text-lg font-semibold text-[#10243A] dark:text-white">
        {title}
      </h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        {description}
      </p>
      {(primaryAction || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="rounded-md bg-[#16A36A] px-4 py-2 text-sm font-medium text-white hover:bg-[#128A59] transition-colors whitespace-nowrap"
            >
              {primaryAction.label}
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#16273A] px-4 py-2 text-sm font-medium text-[#172B3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
            >
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
