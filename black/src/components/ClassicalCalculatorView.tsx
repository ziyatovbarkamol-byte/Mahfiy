import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Save, Play, Check, Copy } from 'lucide-react';
import type { Translations } from '../core/i18n/translations.ts';
import { parseExpression } from '../core/parser/index.ts';
import {
  STAGE1_BENCHMARKS,
  computeTrapezoidalIntegral,
  type IntegralResult,
  type IntegralSuccess,
} from '../core/quadrature/index.ts';
import { MathFormula } from './MathFormula.tsx';
import { IntegralPlot } from './IntegralPlot.tsx';
import { PageHeader } from './PageHeader.tsx';

export interface CalculatorDraft {
  expression: string;
  lowerBoundRaw: string;
  upperBoundRaw: string;
  n: number;
  exactValue: number | null;
  exactLabel: string | null;
}

interface ClassicalCalculatorViewProps {
  t: Translations;
  draft: CalculatorDraft;
  onDraftChange: (next: CalculatorDraft) => void;
  onSaveResult: (result: IntegralSuccess) => void;
}

function getStatusText(status: IntegralSuccess['verificationStatus'], t: Translations): string {
  switch (status) {
    case 'verified':
      return t.calc.statusVerified;
    case 'warning':
      return t.calc.statusWarning;
    case 'unverified':
      return t.calc.statusUnverified;
    case 'failed':
      return t.calc.statusFailed;
  }
}

function getStatusClass(status: IntegralSuccess['verificationStatus']): string {
  switch (status) {
    case 'verified':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'warning':
      return 'text-amber-700 dark:text-amber-400';
    case 'unverified':
      return 'text-slate-600 dark:text-slate-400';
    case 'failed':
      return 'text-rose-700 dark:text-rose-400';
  }
}

export function ClassicalCalculatorView({
  t,
  draft,
  onDraftChange,
  onSaveResult,
}: ClassicalCalculatorViewProps) {
  const [nInput, setNInput] = useState<string>(String(draft.n));
  const [result, setResult] = useState<IntegralResult | null>(() =>
    computeTrapezoidalIntegral({
      expression: draft.expression,
      lowerBoundRaw: draft.lowerBoundRaw,
      upperBoundRaw: draft.upperBoundRaw,
      n: draft.n,
      exactValue: draft.exactValue,
      exactLabel: draft.exactLabel,
    }),
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<'value' | 'latex' | null>(null);
  const [showTrapezoids, setShowTrapezoids] = useState(true);

  useEffect(() => {
    setNInput(String(draft.n));
    setResult(
      computeTrapezoidalIntegral({
        expression: draft.expression,
        lowerBoundRaw: draft.lowerBoundRaw,
        upperBoundRaw: draft.upperBoundRaw,
        n: draft.n,
        exactValue: draft.exactValue,
        exactLabel: draft.exactLabel,
      }),
    );
    setSavedNotice(false);
  }, [draft.expression, draft.lowerBoundRaw, draft.upperBoundRaw, draft.n, draft.exactValue, draft.exactLabel]);

  const livePreview = useMemo(() => {
    const parsed = parseExpression(draft.expression, { allowedVariables: ['x'] });
    const lo = draft.lowerBoundRaw.trim() || 'a';
    const hi = draft.upperBoundRaw.trim() || 'b';
    const loLatex = lo.replace(/\bpi\b/gi, '\\pi');
    const hiLatex = hi.replace(/\bpi\b/gi, '\\pi');
    if (parsed.ok) {
      return {
        ok: true as const,
        latex: `\\int_{${loLatex}}^{${hiLatex}} \\left(${parsed.latex}\\right) dx`,
      };
    }
    return { ok: false as const, message: parsed.error.message };
  }, [draft.expression, draft.lowerBoundRaw, draft.upperBoundRaw]);

  const activePresetId = useMemo(() => {
    const match = STAGE1_BENCHMARKS.find(
      (b) =>
        b.expression === draft.expression.trim() &&
        b.lowerBoundRaw === draft.lowerBoundRaw.trim() &&
        b.upperBoundRaw === draft.upperBoundRaw.trim(),
    );
    return match ? match.id : 'custom';
  }, [draft.expression, draft.lowerBoundRaw, draft.upperBoundRaw]);

  const handlePresetChange = (presetId: string) => {
    if (presetId === 'custom') return;
    const preset = STAGE1_BENCHMARKS.find((b) => b.id === presetId);
    if (!preset) return;
    const nextDraft: CalculatorDraft = {
      expression: preset.expression,
      lowerBoundRaw: preset.lowerBoundRaw,
      upperBoundRaw: preset.upperBoundRaw,
      n: preset.defaultN,
      exactValue: preset.exactValue,
      exactLabel: preset.exactLabel,
    };
    setNInput(String(preset.defaultN));
    onDraftChange(nextDraft);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsedN = Number(nInput);
    const computed = computeTrapezoidalIntegral({
      expression: draft.expression,
      lowerBoundRaw: draft.lowerBoundRaw,
      upperBoundRaw: draft.upperBoundRaw,
      n: parsedN,
      exactValue: draft.exactValue,
      exactLabel: draft.exactLabel,
    });
    setResult(computed);
    setSavedNotice(false);
    if (Number.isInteger(parsedN) && parsedN >= 1 && parsedN <= 10000 && parsedN !== draft.n) {
      onDraftChange({ ...draft, n: parsedN });
    }
  };

  const handleSave = () => {
    if (!result || !result.ok) return;
    onSaveResult(result);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleCopy = (text: string, target: 'value' | 'latex') => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      window.setTimeout(() => setCopiedTarget(null), 1800);
    }
  };

  const getPresetLabel = (labelKey: string): string => {
    return (t.calc as Record<string, string>)[labelKey] ?? labelKey;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`${t.stageTag} · ${t.calc.methodTrap}`}
        title={t.calc.heading}
        subtitle={t.calc.subtitle}
        formula={String.raw`\int_a^b f(x)\,dx \approx \frac{b-a}{N}\left[\frac{f(a)+f(b)}{2}+\sum_{k=1}^{N-1}f(x_k)\right]`}
      />

      {/* Asymmetric Split Scientific Console */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Control Column */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-4 xl:sticky xl:top-20 lab-card rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div>
            <label
              htmlFor="preset-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              {t.calc.presetLabel}
            </label>
            <select
              id="preset-select"
              value={activePresetId}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
            >
              <option value="custom">{t.calc.presetCustom}</option>
              {STAGE1_BENCHMARKS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {getPresetLabel(preset.labelKey)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="expr-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              {t.calc.exprLabel}
            </label>
            <input
              id="expr-input"
              type="text"
              value={draft.expression}
              onChange={(e) =>
                onDraftChange({
                  ...draft,
                  expression: e.target.value,
                  exactValue: null,
                  exactLabel: null,
                })
              }
              placeholder={t.calc.exprPlaceholder}
              spellCheck={false}
              className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                { label: 'x²', insert: 'x^2' },
                { label: 'x^', insert: '^' },
                { label: '√()', insert: 'sqrt()' },
                { label: 'π', insert: 'pi' },
                { label: 'e', insert: 'e' },
                { label: 'sin', insert: 'sin()' },
                { label: 'cos', insert: 'cos()' },
                { label: 'exp', insert: 'exp()' },
                { label: 'ln', insert: 'ln()' },
                { label: '|x|', insert: 'abs()' },
                { label: '/', insert: ' / ' },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => {
                    const input = document.getElementById('expr-input') as HTMLInputElement | null;
                    const cur = draft.expression;
                    const start = input?.selectionStart ?? cur.length;
                    const end = input?.selectionEnd ?? cur.length;
                    const nextVal = cur.slice(0, start) + btn.insert + cur.slice(end);
                    onDraftChange({
                      ...draft,
                      expression: nextVal,
                      exactValue: null,
                      exactLabel: null,
                    });
                    if (input) {
                      window.requestAnimationFrame(() => {
                        input.focus();
                        const caretOffset = btn.insert.endsWith('()') ? btn.insert.length - 1 : btn.insert.length;
                        const nextPos = start + caretOffset;
                        input.setSelectionRange(nextPos, nextPos);
                      });
                    }
                  }}
                  className="px-2 py-1 font-mono text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded transition-colors cursor-pointer"
                >
                  {btn.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              2x · x^2 · x**2 · x² · √x · 2sin(x) · 0,5 · f(x)=...
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="bound-a"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                {t.calc.lowerLabel}
              </label>
              <input
                id="bound-a"
                type="text"
                value={draft.lowerBoundRaw}
                onChange={(e) =>
                  onDraftChange({
                    ...draft,
                    lowerBoundRaw: e.target.value,
                    exactValue: null,
                    exactLabel: null,
                  })
                }
                spellCheck={false}
                className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
              />
            </div>

            <div>
              <label
                htmlFor="bound-b"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                {t.calc.upperLabel}
              </label>
              <input
                id="bound-b"
                type="text"
                value={draft.upperBoundRaw}
                onChange={(e) =>
                  onDraftChange({
                    ...draft,
                    upperBoundRaw: e.target.value,
                    exactValue: null,
                    exactLabel: null,
                  })
                }
                spellCheck={false}
                className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="n-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              {t.calc.nLabel}
            </label>
            <input
              id="n-input"
              type="number"
              min={1}
              max={10000}
              step={1}
              value={nInput}
              onChange={(e) => setNInput(e.target.value)}
              className="w-full px-3 py-2 font-mono tabular-nums text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
            />
          </div>

          <div className="pt-2 flex flex-col gap-2.5">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              {t.calc.computeBtn}
            </button>

            <button
              type="button"
              disabled={!result || !result.ok}
              onClick={handleSave}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {savedNotice ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  {t.calc.savedFeedback}
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  {t.calc.saveBtn}
                </>
              )}
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.calc.formulaPreview}
              </div>
              {livePreview.ok && (
                <button
                  type="button"
                  onClick={() => handleCopy(livePreview.latex, 'latex')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {copiedTarget === 'latex' ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  LaTeX
                </button>
              )}
            </div>
            {livePreview.ok ? (
              <div className="py-2 px-3 bg-slate-50 dark:bg-slate-950 rounded-md text-slate-900 dark:text-slate-100 overflow-x-auto">
                <MathFormula latex={livePreview.latex} displayMode />
              </div>
            ) : (
              <p className="text-xs text-rose-700 dark:text-rose-400 font-mono">
                {livePreview.message}
              </p>
            )}
          </div>
        </form>

        {/* Right Results & Plot Stage */}
        <div className="xl:col-span-8 space-y-6">
          {!result && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.calc.emptyStatePrompt}
            </div>
          )}

          {result && !result.ok && (
            <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-lg p-6 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-400">
                <span>{t.calc.statusFailed}</span>
                <span aria-hidden="true">·</span>
                <span>{t.calc.errorHeading}</span>
              </div>
              <p className="text-sm font-mono text-slate-800 dark:text-slate-200">
                [{result.issue.code}] {result.issue.message}
              </p>
              {result.expressionLatex && (
                <div className="pt-2 text-slate-800 dark:text-slate-200">
                  <MathFormula latex={result.expressionLatex} />
                </div>
              )}
            </div>
          )}

          {result && result.ok && (
            <>
              {/* Primary Computed Result */}
              <div className="lab-card rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t.calc.valueLabel}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3">
                      <span className="text-3xl sm:text-4xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50 tracking-tight">
                        {result.resultValue.toFixed(10)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(result.resultValue.toFixed(12), 'value')}
                        aria-label="Copy result"
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer print:hidden"
                      >
                        {copiedTarget === 'value' ? (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {result.reversedBounds && (
                      <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                        {t.calc.reversedBoundsNote}
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t.calc.statusLabel}
                    </div>
                    <div className={`mt-1 text-sm font-semibold ${getStatusClass(result.verificationStatus)}`}>
                      {getStatusText(result.verificationStatus, t)}
                    </div>
                  </div>
                </div>

                {/* Method & Parameters Metadata Row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">{t.calc.methodLabel}</div>
                    <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {t.calc.methodTrap}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">{t.calc.paramsLabel}</div>
                    <div className="mt-1 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      N = {result.parameters.n} · h = {result.parameters.stepSize.toExponential(3)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">{t.calc.evalPointsLabel}</div>
                    <div className="mt-1 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {result.parameters.evaluationPoints}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">{t.calc.elapsedLabel}</div>
                    <div className="mt-1 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {result.elapsedMs.toFixed(2)} ms
                    </div>
                  </div>
                </div>
              </div>

              {/* Strictly Separated Theoretical Bound vs Empirical Error */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Theoretical Error Bound */}
                <div className="lab-card rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.calc.theoreticalHeading}
                  </h2>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    <MathFormula latex={String.raw`|R_N| \le \frac{(b-a)^3}{12 N^2} \max_{x \in [a,b]} |f''(x)|`} />
                  </div>
                  <div className="pt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
                    {result.theoreticalBound !== null
                      ? result.theoreticalBound.toExponential(4)
                      : '—'}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {t.calc.estimatedM2Label}:{' '}
                    {result.estimatedM2 !== null ? result.estimatedM2.toExponential(4) : '—'}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {result.theoreticalNoteKey === 'estimated_m2'
                      ? t.calc.theoreticalNoteEstimated
                      : result.theoreticalNoteKey === 'zero_interval'
                        ? t.calc.theoreticalNoteZero
                        : t.calc.theoreticalNoteUnavailable}
                  </p>
                </div>

                {/* Empirical Error & Independent Verification */}
                <div className="lab-card rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.calc.empiricalHeading}
                  </h2>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">{t.calc.refMethodLabel}</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100 text-right">
                        {t.calc.refMethodName}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">{t.calc.refValueLabel}</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {result.referenceValue !== null ? result.referenceValue.toFixed(12) : '—'}
                      </span>
                    </div>
                    {result.exactValue !== null && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">{t.calc.exactValueLabel}</span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {result.exactValue.toFixed(12)}
                          {result.exactLabel ? ` (${result.exactLabel})` : ''}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500 dark:text-slate-400">{t.calc.absErrorLabel}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {result.empiricalError !== null ? result.empiricalError.toExponential(4) : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">{t.calc.relErrorLabel}</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {result.relativeWarning
                          ? '—'
                          : result.relativeError !== null
                            ? `${(result.relativeError * 100).toExponential(3)}%`
                            : '—'}
                      </span>
                    </div>
                  </div>
                  {result.relativeWarning && (
                    <p className="text-xs text-amber-700 dark:text-amber-400">
                      ▲ {t.calc.relNearZeroWarn}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {t.calc.independentNote}
                  </p>
                </div>
              </div>

              {/* Interactive SVG Plot */}
              <IntegralPlot
                samplePoints={result.samplePoints}
                trapezoidNodes={result.trapezoidNodes}
                lowerBound={result.lowerBound}
                upperBound={result.upperBound}
                nodesTruncated={result.nodesTruncated}
                showTrapezoids={showTrapezoids}
                onToggleTrapezoids={() => setShowTrapezoids((v) => !v)}
                labels={{
                  title: t.calc.plotTitle,
                  noteTruncated: t.calc.plotNoteTruncated,
                  legendCurve: t.calc.plotLegendCurve,
                  legendTrap: t.calc.plotLegendTrap,
                  showTrapezoids: t.calc.showTrapezoids,
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
