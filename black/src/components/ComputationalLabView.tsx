import { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import type { Translations } from '../core/i18n/translations.ts';
import { PARSER_LIMITS, evaluateAst, parseExpression } from '../core/parser/index.ts';
import { type TestSuiteReport } from '../core/tests/stage1Suite.ts';
import { MathFormula } from './MathFormula.tsx';
import { PageHeader } from './PageHeader.tsx';

interface ComputationalLabViewProps {
  t: Translations;
  testReport: TestSuiteReport | null;
  onRunTests: () => void;
}

const SAFETY_PROBES = [
  'sin(pi/2) + ln(1 + x^2)',
  '2^3^2',
  '-x^2',
  'eval("1+1")',
  'window.alert(1)',
  '__proto__',
];

export function ComputationalLabView({
  t,
  testReport,
  onRunTests,
}: ComputationalLabViewProps) {
  const [expr, setExpr] = useState('sin(pi/2) + ln(1 + x^2)');
  const [sampleX, setSampleX] = useState('1');

  const parsed = useMemo(() => parseExpression(expr, { allowedVariables: ['x', 't'] }), [expr]);

  const evalSample = useMemo(() => {
    if (!parsed.ok) return null;
    const xVal = Number(sampleX);
    if (!Number.isFinite(xVal)) return null;
    return evaluateAst(parsed.ast, { x: xVal, t: xVal });
  }, [parsed, sampleX]);

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={`${t.stageTag} · Zero-Eval AST & Verification`}
        title={t.lab.heading}
        subtitle={t.lab.subtitle}
      />

      {/* Safe AST Parser Inspector */}
      <section className="lab-card rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.lab.parserTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.lab.parserDesc}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-3">
            <label
              htmlFor="lab-expr"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              {t.lab.testInputLabel} ({t.lab.allowedVarsLabel}: x, t)
            </label>
            <input
              id="lab-expr"
              type="text"
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
              spellCheck={false}
              className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
            />
          </div>

          <div>
            <label
              htmlFor="lab-x"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              {t.lab.metricsEvalAt} (x = t)
            </label>
            <input
              id="lab-x"
              type="number"
              step="any"
              value={sampleX}
              onChange={(e) => setSampleX(e.target.value)}
              className="w-full px-3 py-2 font-mono tabular-nums text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">{t.lab.safetySamplesLabel}</span>
          {SAFETY_PROBES.map((probe) => (
            <button
              key={probe}
              type="button"
              onClick={() => setExpr(probe)}
              className="px-2.5 py-1 font-mono bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded transition-colors cursor-pointer"
            >
              {probe}
            </button>
          ))}
        </div>

        {/* Parse Outcome */}
        {parsed.ok ? (
          <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                {t.lab.parseValid}
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {t.lab.metricsNodes}: {parsed.nodeCount}/{PARSER_LIMITS.MAX_AST_NODES} ·{' '}
                {t.lab.metricsDepth}: {parsed.depth}/{PARSER_LIMITS.MAX_DEPTH}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  {t.lab.latexTitle}
                </div>
                <div className="text-slate-900 dark:text-slate-100">
                  <MathFormula latex={parsed.latex} displayMode />
                </div>
                <div className="mt-2 font-mono text-xs text-slate-600 dark:text-slate-400 break-all">
                  {parsed.latex}
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md p-4">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  {t.lab.metricsEval}
                </div>
                {evalSample && evalSample.ok ? (
                  <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
                    {evalSample.value.toFixed(10)}
                  </div>
                ) : (
                  <div className="font-mono text-xs text-rose-700 dark:text-rose-400">
                    {evalSample ? `${evalSample.code}: ${evalSample.message}` : '—'}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  {t.lab.tokensTitle}
                </div>
                <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md p-3 font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto max-h-60">
                  {parsed.tokens.map((tok, i) => (
                    <div key={`${tok.position}-${i}`} className="py-0.5">
                      <span className="text-slate-400">{String(i).padStart(2, '0')}</span>{' '}
                      <span className="text-blue-900 dark:text-blue-400">{tok.type}</span>{' '}
                      <span>"{tok.value}"</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  {t.lab.astTitle}
                </div>
                <pre className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md p-3 font-mono text-xs text-slate-800 dark:text-slate-200 overflow-auto max-h-60">
                  {JSON.stringify(parsed.ast, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        ) : (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-sm font-medium text-rose-700 dark:text-rose-400">
              {t.lab.parseRejected} · {parsed.error.code}
            </div>
            <p className="font-mono text-xs text-slate-700 dark:text-slate-300">
              {parsed.error.message}
            </p>
          </div>
        )}
      </section>

      {/* Automated Test Suite */}
      <section className="lab-card rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.lab.testsTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.lab.testsDesc}
            </p>
          </div>

          <button
            type="button"
            onClick={onRunTests}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-4 h-4" />
            {t.lab.runTestsBtn}
          </button>
        </div>

        {testReport && (
          <>
            <div className="px-6 py-3 flex flex-wrap items-center gap-6 text-xs font-mono tabular-nums bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                {t.lab.passedLabel}: {testReport.passed}/{testReport.total}
              </span>
              <span
                className={
                  testReport.failed > 0
                    ? 'text-rose-700 dark:text-rose-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                {t.lab.failedLabel}: {testReport.failed}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {t.lab.durationLabel}: {testReport.durationMs.toFixed(1)} ms
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">{t.lab.colTestGroup}</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">{t.lab.colTestName}</th>
                    <th className="py-2.5 px-4">{t.lab.colTestDetail}</th>
                    <th className="py-2.5 px-4 whitespace-nowrap text-right">{t.lab.colTestStatus}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {testReport.cases.map((tc, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {tc.group}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {tc.name}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                        {tc.detail}
                      </td>
                      <td
                        className={`py-2.5 px-4 font-mono font-semibold text-right whitespace-nowrap ${
                          tc.passed
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {tc.passed ? '✓ PASS' : '✕ FAIL'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
