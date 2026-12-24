import { MathFormula } from './MathFormula.tsx';

interface PageHeaderProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  formula?: string;
}

export function PageHeader({ kicker, title, subtitle, formula }: PageHeaderProps) {
  return (
    <div className="lab-card rounded-xl px-6 py-5 sm:px-7 sm:py-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 print-break-inside-avoid">
      <div className="max-w-2xl space-y-1.5">
        {kicker && (
          <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-blue-800 dark:text-sky-400">
            {kicker}
          </p>
        )}
        <h1 className="text-2xl sm:text-[1.75rem] font-semibold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance] leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>

      {formula && (
        <div className="shrink-0 max-w-full overflow-x-auto rounded-lg bg-slate-50 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-800 px-4 py-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100">
          <MathFormula latex={formula} />
        </div>
      )}
    </div>
  );
}
