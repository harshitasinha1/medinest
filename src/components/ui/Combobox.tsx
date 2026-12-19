import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

export interface ComboboxOption {
  id: string;
  label: string;
  subtitle?: string;
  meta?: string;
  badge?: string;
}

export interface ComboboxProps {
  options: ComboboxOption[];
  onSelect: (option: ComboboxOption) => void;
  placeholder?: string;
  className?: string;
}

export const Combobox: React.FC<ComboboxProps> = ({
  options,
  onSelect,
  placeholder = 'Search and press Enter...',
  className = '',
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 8);
    return options
      .filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          o.subtitle?.toLowerCase().includes(q) ||
          o.meta?.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [options, query]);

  const handleSelect = (opt: ComboboxOption) => {
    onSelect(opt);
    setQuery('');
    setOpen(false);
    setActiveIdx(0);
  };

  return (
    <div className={`relative ${className}`}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          value={query}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIdx(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActiveIdx((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIdx((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter' && open && filtered[activeIdx]) {
              e.preventDefault();
              handleSelect(filtered[activeIdx]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          className="h-10 w-full rounded-control border border-line-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
        />
      </div>
      {open && filtered.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-card border border-line bg-surface p-1 shadow-elevated"
        >
          {filtered.map((opt, idx) => (
            <li key={opt.id} role="option" aria-selected={idx === activeIdx}>
              <button
                type="button"
                onMouseDown={() => handleSelect(opt)}
                className={`flex w-full items-center justify-between gap-2 rounded-control px-3 py-2 text-left text-sm ${
                  idx === activeIdx ? 'bg-primary-soft text-primary' : 'text-ink hover:bg-subtle'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{opt.label}</div>
                  {opt.subtitle && <div className="truncate text-xs text-ink-muted">{opt.subtitle}</div>}
                </div>
                {opt.meta && (
                  <span className="shrink-0 text-xs font-medium text-ink-secondary tabular-nums">
                    {opt.meta}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
