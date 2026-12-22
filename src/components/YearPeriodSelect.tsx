import React from 'react';
import { Calendar } from 'lucide-react';

interface YearPeriodSelectProps {
  selectedYear: string;
  availableYears: string[];
  onChangeYear: (year: string) => void;
  variant?: 'compact' | 'inline' | 'full';
  className?: string;
}

export const YearPeriodSelect: React.FC<YearPeriodSelectProps> = ({
  selectedYear,
  availableYears,
  onChangeYear,
  variant = 'inline',
  className = '',
}) => {
  const isFiltered = selectedYear !== 'all';

  if (variant === 'full') {
    return (
      <label
        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-bold ${
          isFiltered
            ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400'
            : 'theme-border bg-slate-100/80 dark:bg-slate-800/80 text-[var(--text-main)]'
        } ${className}`}
      >
        <span className="inline-flex items-center gap-1.5 shrink-0">
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          Periode
        </span>
        <select
          value={selectedYear}
          onChange={(e) => onChangeYear(e.target.value)}
          aria-label="Pilih periode tahun"
          className="bg-transparent font-bold text-xs focus:outline-none cursor-pointer text-right min-w-[96px]"
        >
          <option value="all" className="text-slate-900 bg-white dark:text-slate-100 dark:bg-slate-900">
            Semua Tahun
          </option>
          {availableYears.map((yr) => (
            <option
              key={yr}
              value={yr}
              className="text-slate-900 bg-white dark:text-slate-100 dark:bg-slate-900"
            >
              Tahun {yr}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <label
      title="Filter data berdasarkan periode tahun"
      className={`inline-flex items-center gap-1.5 rounded-xl border font-bold text-xs transition-colors shrink-0 ${
        variant === 'compact' ? 'min-h-[36px] px-2.5 py-1.5' : 'min-h-[38px] px-3 py-2'
      } ${
        isFiltered
          ? 'border-blue-500/45 bg-blue-500/12 text-blue-600 dark:text-blue-400'
          : 'theme-border bg-slate-50/90 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800'
      } ${className}`}
    >
      <Calendar className={`w-3.5 h-3.5 shrink-0 ${isFiltered ? 'text-blue-500' : 'theme-text-muted'}`} />
      <select
        value={selectedYear}
        onChange={(e) => onChangeYear(e.target.value)}
        aria-label="Pilih periode tahun"
        className="bg-transparent font-bold text-xs focus:outline-none cursor-pointer pr-0.5"
      >
        <option value="all" className="text-slate-900 bg-white dark:text-slate-100 dark:bg-slate-900">
          {variant === 'compact' ? 'Semua Thn' : 'Semua Tahun'}
        </option>
        {availableYears.map((yr) => (
          <option
            key={yr}
            value={yr}
            className="text-slate-900 bg-white dark:text-slate-100 dark:bg-slate-900"
          >
            {variant === 'compact' ? yr : `Tahun ${yr}`}
          </option>
        ))}
      </select>
    </label>
  );
};
