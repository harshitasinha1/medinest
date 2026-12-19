import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const padMap = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

export const Card: React.FC<CardProps> = ({
  padding = 'md',
  className = '',
  children,
  ...props
}) => (
  <div
    className={`rounded-card border border-line bg-surface shadow-card ${padMap[padding]} ${className}`}
    {...props}
  >
    {children}
  </div>
);

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'primary' | 'warm' | 'danger' | 'success';
  onClick?: () => void;
}

const accentBar = {
  default: 'bg-line-strong',
  primary: 'bg-primary',
  warm: 'bg-warm',
  danger: 'bg-status-danger',
  success: 'bg-status-success',
};

const iconTone = {
  default: 'bg-subtle text-ink-secondary',
  primary: 'bg-primary-soft text-primary',
  warm: 'bg-warm-soft text-warm',
  danger: 'bg-status-danger-bg text-status-danger',
  success: 'bg-status-success-bg text-status-success',
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  hint,
  icon,
  tone = 'primary',
  onClick,
}) => (
  <Card
    onClick={onClick}
    className={`relative overflow-hidden flex flex-col justify-between gap-4 ${
      onClick ? 'cursor-pointer hover:-translate-y-0.5 hover:border-line-strong transition-all' : ''
    }`}
  >
    <span className={`absolute left-0 top-0 bottom-0 w-1 ${accentBar[tone]}`} aria-hidden="true" />
    <div className="flex items-start justify-between gap-3">
      <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-muted">{label}</span>
      {icon && (
        <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${iconTone[tone]}`}>
          {icon}
        </span>
      )}
    </div>
    <div>
      <div className="font-serif text-3xl font-semibold tracking-tight text-ink tabular-nums leading-none">
        {value}
      </div>
      {hint && <p className="mt-2 text-xs text-ink-secondary">{hint}</p>}
    </div>
  </Card>
);
