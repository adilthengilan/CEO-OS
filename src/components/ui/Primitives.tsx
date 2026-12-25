import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function Surface({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-lg bg-[#131822] border border-white/[0.075] ${className}`}>
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-white/[0.07]">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100 text-balance">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-slate-400 max-w-3xl leading-relaxed">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function MetricBlock({
  label,
  value,
  context,
  tone = 'neutral',
  action,
}: {
  label: string;
  value: string;
  context?: string;
  tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent';
  action?: React.ReactNode;
}) {
  const toneText =
    tone === 'good'
      ? 'text-emerald-400'
      : tone === 'warn'
        ? 'text-amber-400'
        : tone === 'bad'
          ? 'text-rose-400'
          : tone === 'accent'
            ? 'text-[#5B8CFF]'
            : 'text-slate-400';

  return (
    <div className="p-5 flex flex-col justify-between gap-2 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-400 truncate">{label}</span>
        {action}
      </div>
      <div className="text-2xl font-semibold font-mono tabular-nums tracking-tight text-slate-100 truncate">
        {value}
      </div>
      {context && <div className={`text-xs ${toneText} leading-snug`}>{context}</div>}
    </div>
  );
}

export function ProgressBar({
  value,
  max,
  tone = 'accent',
  heightClass = 'h-1.5',
}: {
  value: number;
  max: number;
  tone?: 'accent' | 'good' | 'warn' | 'bad';
  heightClass?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const barColor =
    tone === 'good'
      ? 'bg-emerald-500'
      : tone === 'warn'
        ? 'bg-amber-500'
        : tone === 'bad'
          ? 'bg-rose-500'
          : 'bg-[#1456FF]';

  return (
    <div className={`w-full rounded-full bg-white/[0.06] overflow-hidden ${heightClass}`}>
      <div
        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-white/[0.075] bg-[#131822] px-6 py-12 text-center">
      <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-400 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 w-full max-w-xl h-full bg-[#0E121A] border-l border-white/[0.09] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-100 truncate">{title}</h2>
            {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto executive-scroll px-6 py-5">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-white/[0.07] bg-[#0B0E14]/70 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function FieldLabel({
  htmlFor,
  children,
}: {
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-medium text-slate-300 mb-1.5">
      {children}
    </label>
  );
}

export const inputClassName =
  'w-full rounded-md bg-[#0B0E14] border border-white/[0.1] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#1456FF] focus:ring-1 focus:ring-[#1456FF]/40 transition-colors';

export const buttonPrimaryClassName =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#1456FF] hover:bg-[#1047DB] disabled:opacity-45 disabled:pointer-events-none text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const buttonSecondaryClassName =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#181F2C] hover:bg-[#20293A] border border-white/[0.08] disabled:opacity-45 disabled:pointer-events-none text-sm font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export const buttonGhostClassName =
  'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md hover:bg-white/[0.06] disabled:opacity-45 disabled:pointer-events-none text-xs font-medium text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer';
