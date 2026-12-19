import React from 'react';
import { CLINIC_CONFIG } from '@/config/clinic';

export const BrandLogo: React.FC<{
  inverted?: boolean;
  compact?: boolean;
}> = ({ inverted = false, compact = false }) => (
  <div className="flex items-center gap-2.5 select-none">
    <span
      className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-serif text-base font-semibold tracking-tight ${
        inverted ? 'bg-warm text-white shadow-sm' : 'bg-primary text-ink-inverse shadow-sm'
      }`}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20c4.5-2.5 7-6.5 7-11a7 7 0 0 0-7-5 7 7 0 0 0-7 5c0 4.5 2.5 8.5 7 11Z" />
        <path d="M12 8v6M9 11h6" />
      </svg>
    </span>
    {!compact && (
      <div className="leading-none">
        <div className={`font-serif text-xl font-semibold tracking-tight ${inverted ? 'text-ink-inverse' : 'text-ink'}`}>
          {CLINIC_CONFIG.brand.name}
        </div>
        <div className={`mt-1 text-[10px] font-medium uppercase tracking-[0.14em] ${inverted ? 'text-ink-inverse/65' : 'text-ink-muted'}`}>
          {CLINIC_CONFIG.brand.tagline}
        </div>
      </div>
    )}
  </div>
);
