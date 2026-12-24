import { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import type { Language } from '../core/i18n/translations.ts';
import { parseExpression } from '../core/parser/index.ts';
import {
  ALL_QUADRATURE_METHODS,
  runQuadratureMethod,
  runWeightedQuadrature,
  type MethodRunResult,
  type WeightedMethodId,
} from '../core/quadrature/methods.ts';
import { MathFormula } from './MathFormula.tsx';
import { PageHeader } from './PageHeader.tsx';

interface ModernMethodsViewProps {
  lang: Language;
}

const INPUT_CLS =
  'w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500';

const LABELS = {
  uz: {
    title: 'Barcha klassik va zamonaviy kvadratura usullari',
    subtitle:
      '14 ta usulni bir vaqtning o‘zida taqqoslang. N cheklovlari (Simpson 1/3 juft, 3/8 uchga karrali) va maxsus nuqtalar tekshiriladi.',
    expr: 'Funksiya f(x)',
    lower: 'Quyi chegara a',
    upper: 'Yuqori chegara b',
    nLabel: 'Parametr N',
    runAll: 'Ishga tushirish',
    colMethod: 'Usul',
    colGroup: 'Tur',
    colParams: 'Parametrlar',
    colVal: 'Natija',
    colErr: 'Amaliy xato',
    colEvals: 'Baholashlar',
    colTime: 'Vaqt',
    colStatus: 'Holat / Izoh',
    weightedTitle: 'Vaznli Gauss kvadraturalari (alohida jadval)',
    weightedSubtitle: 'Har bir usul o‘z vazn funksiyasi va integrallash oralig‘ida alohida hisoblanadi.',
    orderLabel: 'Tartib n',
    classical: 'Klassik',
    modern: 'Zamonaviy',
    statusVerified: '✓ tasdiqlangan',
    statusWarning: '▲ ogohlantirish',
    statusUnverified: '○ tekshirilmagan',
    nearZeroRef: 'etalon ≈ 0',
    previewLabel: 'Ko‘rinishi',
  },
  en: {
    title: 'All Classical & Modern Quadrature Methods',
    subtitle:
      'Compare 14 quadrature methods side by side. Enforces N constraints (even for Simpson 1/3, multiple of 3 for 3/8) and singularity guards.',
    expr: 'Integrand f(x)',
    lower: 'Lower bound a',
    upper: 'Upper bound b',
    nLabel: 'Parameter N',
    runAll: 'Run All',
    colMethod: 'Method',
    colGroup: 'Group',
    colParams: 'Parameters',
    colVal: 'Value',
    colErr: 'Empirical Error',
    colEvals: 'Evals',
    colTime: 'Time',
    colStatus: 'Status / Reason',
    weightedTitle: 'Weighted Gauss Rules (Separate Table)',
    weightedSubtitle: 'Each rule is evaluated with its own weight function and canonical domain.',
    orderLabel: 'Order n',
    classical: 'Classical',
    modern: 'Modern',
    statusVerified: '✓ verified',
    statusWarning: '▲ warning',
    statusUnverified: '○ unverified',
    nearZeroRef: 'near-zero ref',
    previewLabel: 'Preview',
  },
  ru: {
    title: 'Все классические и современные методы квадратуры',
    subtitle:
      'Сравните 14 методов одновременно. Проверяются ограничения на N (чётное для Симпсона 1/3, кратное 3 для 3/8) и особые точки.',
    expr: 'Функция f(x)',
    lower: 'Нижний предел a',
    upper: 'Верхний предел b',
    nLabel: 'Параметр N',
    runAll: 'Запустить',
    colMethod: 'Метод',
    colGroup: 'Группа',
    colParams: 'Параметры',
    colVal: 'Результат',
    colErr: 'Практ. ошибка',
    colEvals: 'Вызовы',
    colTime: 'Время',
    colStatus: 'Статус / Причина',
    weightedTitle: 'Весовые формулы Гаусса (отдельная таблица)',
    weightedSubtitle: 'Каждый метод считается со своей весовой функцией и областью интегрирования.',
    orderLabel: 'Порядок n',
    classical: 'Классич.',
    modern: 'Соврем.',
    statusVerified: '✓ проверено',
    statusWarning: '▲ предупреждение',
    statusUnverified: '○ не проверено',
    nearZeroRef: 'эталон ≈ 0',
    previewLabel: 'Формула',
  },
} as const;

const METHOD_NAMES: Record<string, Record<Language, string>> = {
  left_rectangle: { uz: 'Chap to‘rtburchak', en: 'Left Rectangle', ru: 'Левые прямоугольники' },
  right_rectangle: { uz: 'O‘ng to‘rtburchak', en: 'Right Rectangle', ru: 'Правые прямоугольники' },
  midpoint: { uz: 'O‘rta nuqta', en: 'Midpoint Rectangle', ru: 'Средние прямоугольники' },
  trapezoidal: { uz: 'Trapetsiya', en: 'Trapezoidal', ru: 'Трапеций' },
  simpson_13: { uz: 'Simpson 1/3', en: 'Simpson 1/3', ru: 'Симпсон 1/3' },
  simpson_38: { uz: 'Simpson 3/8', en: 'Simpson 3/8', ru: 'Симпсон 3/8' },
  romberg: { uz: 'Romberg', en: 'Romberg', ru: 'Ромберг' },
  clenshaw_curtis: { uz: 'Clenshaw-Curtis', en: 'Clenshaw-Curtis', ru: 'Кленшоу-Кёртис' },
  gauss_legendre: { uz: 'Gauss-Legendre', en: 'Gauss-Legendre', ru: 'Гаусс-Лежандр' },
  gauss_kronrod: { uz: 'Gauss-Kronrod (G/K)', en: 'Gauss-Kronrod (G/K)', ru: 'Гаусс-Кронрод (G/K)' },
  adaptive_simpson: { uz: 'Adaptiv Simpson', en: 'Adaptive Simpson', ru: 'Адаптивный Симпсон' },
  tanh_sinh: { uz: 'Tanh-Sinh (DE)', en: 'Tanh-Sinh (DE)', ru: 'Tanh-Sinh (DE)' },
  monte_carlo: { uz: 'Monte-Karlo (95% CI)', en: 'Monte Carlo (95% CI)', ru: 'Монте-Карло (95% ДИ)' },
  sobol_qmc: { uz: 'Sobol QMC', en: 'Sobol QMC', ru: 'Соболь QMC' },
  gauss_chebyshev: { uz: 'Gauss-Chebyshev', en: 'Gauss-Chebyshev', ru: 'Гаусс-Чебышёв' },
  gauss_hermite: { uz: 'Gauss-Hermite', en: 'Gauss-Hermite', ru: 'Гаусс-Эрмит' },
  gauss_laguerre: { uz: 'Gauss-Laguerre', en: 'Gauss-Laguerre', ru: 'Гаусс-Лагерр' },
};

const WEIGHTED_LIMITS: Record<WeightedMethodId, { lo: string; hi: string; weight: string }> = {
  gauss_chebyshev: { lo: '-1', hi: '1', weight: String.raw`\frac{1}{\sqrt{1-x^2}}` },
  gauss_hermite: { lo: String.raw`-\infty`, hi: String.raw`+\infty`, weight: String.raw`e^{-x^2}` },
  gauss_laguerre: { lo: '0', hi: String.raw`+\infty`, weight: String.raw`e^{-x}` },
};

const QUICK_TESTS = [
  { label: 'exp(x) [0,1]', expr: 'exp(x)', a: '0', b: '1', exact: Math.E - 1 },
  { label: '1/(1+x²) [0,1]', expr: '1/(1+x^2)', a: '0', b: '1', exact: Math.PI / 4 },
  { label: 'ln(1+x²) [0,1]', expr: 'ln(1+x^2)', a: '0', b: '1', exact: Math.log(2) - 2 + Math.PI / 2 },
  { label: 'exp(-x²) [0,1]', expr: 'exp(-x^2)', a: '0', b: '1', exact: null },
  { label: '√x [0,1]', expr: 'sqrt(x)', a: '0', b: '1', exact: 2 / 3 },
  { label: '1/√x [0,1]', expr: '1/sqrt(x)', a: '0', b: '1', exact: 2 },
  { label: 'sin(20x) [0,1]', expr: 'sin(20*x)', a: '0', b: '1', exact: (1 - Math.cos(20)) / 20 },
  { label: 'sin(100x) [0,1]', expr: 'sin(100*x)', a: '0', b: '1', exact: (1 - Math.cos(100)) / 100 },
  { label: 'tan(2x) [0,1]', expr: 'tan(2*x)', a: '0', b: '1', exact: null },
];

export function ModernMethodsView({ lang }: ModernMethodsViewProps) {
  const L = LABELS[lang];
  const [expr, setExpr] = useState('1/(1+x^2)');
  const [a, setA] = useState('0');
  const [b, setB] = useState('1');
  const [nVal, setNVal] = useState(60);
  const [exact, setExact] = useState<number | null>(Math.PI / 4);
  const [wExpr, setWExpr] = useState('cos(x)');
  const [wOrder, setWOrder] = useState(16);
  const [runNonce, setRunNonce] = useState(0);

  const previewLatex = useMemo(() => {
    const parsed = parseExpression(expr, { allowedVariables: ['x'] });
    if (!parsed.ok) return null;
    const lo = a.trim().replace(/\bpi\b/gi, '\\pi') || 'a';
    const hi = b.trim().replace(/\bpi\b/gi, '\\pi') || 'b';
    return `\\int_{${lo}}^{${hi}} \\left(${parsed.latex}\\right) dx`;
  }, [expr, a, b]);

  const results: MethodRunResult[] = useMemo(() => {
    void runNonce;
    return ALL_QUADRATURE_METHODS.map((m) => {
      const targetN =
        m.id === 'romberg'
          ? Math.min(7, Math.max(4, Math.round(Math.log2(Math.max(8, nVal)))))
          : m.id === 'gauss_legendre'
            ? Math.min(32, Math.max(8, Math.round(nVal / 2)))
            : m.id === 'gauss_kronrod'
              ? 15
              : m.id === 'tanh_sinh'
                ? 6
                : m.id === 'monte_carlo' || m.id === 'sobol_qmc'
                  ? Math.max(1024, nVal * 32)
                  : nVal;
      return runQuadratureMethod(m.id, expr, a, b, targetN, exact);
    });
  }, [expr, a, b, nVal, exact, runNonce]);

  const weightedResults = useMemo(() => {
    void runNonce;
    const ids: WeightedMethodId[] = ['gauss_chebyshev', 'gauss_hermite', 'gauss_laguerre'];
    return ids.map((id) => runWeightedQuadrature(id, wExpr, wOrder));
  }, [wExpr, wOrder, runNonce]);

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="14 Quadrature · 3 Weighted Gauss"
        title={L.title}
        subtitle={L.subtitle}
        formula={previewLatex ?? undefined}
      />

      {/* Controls */}
      <div className="lab-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {L.expr}
            </label>
            <input
              type="text"
              value={expr}
              spellCheck={false}
              onChange={(e) => {
                setExpr(e.target.value);
                setExact(null);
              }}
              className={INPUT_CLS}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {L.lower}
            </label>
            <input
              type="text"
              value={a}
              spellCheck={false}
              onChange={(e) => {
                setA(e.target.value);
                setExact(null);
              }}
              className={INPUT_CLS}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {L.upper}
            </label>
            <input
              type="text"
              value={b}
              spellCheck={false}
              onChange={(e) => {
                setB(e.target.value);
                setExact(null);
              }}
              className={INPUT_CLS}
            />
          </div>
          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {L.nLabel}
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              value={nVal}
              onChange={(e) => setNVal(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-2.5 py-2 font-mono tabular-nums text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setRunNonce((x) => x + 1)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              {L.runAll}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TESTS.map((qt) => (
              <button
                key={qt.label}
                type="button"
                onClick={() => {
                  setExpr(qt.expr);
                  setA(qt.a);
                  setB(qt.b);
                  setExact(qt.exact);
                }}
                className={`px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer ${
                  expr === qt.expr && a === qt.a && b === qt.b
                    ? 'bg-blue-900 text-white dark:bg-blue-600'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {qt.label}
              </button>
            ))}
          </div>

          {previewLatex && (
            <div className="text-xs text-slate-700 dark:text-slate-300 overflow-x-auto px-2">
              <MathFormula latex={previewLatex} />
            </div>
          )}
        </div>
      </div>

      {/* Comparison Table */}
      <div className="lab-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">{L.colMethod}</th>
                <th className="py-3 px-3">{L.colGroup}</th>
                <th className="py-3 px-3">{L.colParams}</th>
                <th className="py-3 px-3 text-right">{L.colVal}</th>
                <th className="py-3 px-3 text-right">{L.colErr}</th>
                <th className="py-3 px-3 text-right">{L.colEvals}</th>
                <th className="py-3 px-3 text-right">{L.colTime}</th>
                <th className="py-3 px-4">{L.colStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {results.map((r) => {
                const meta = ALL_QUADRATURE_METHODS.find((m) => m.id === r.methodId);
                return (
                  <tr key={r.methodId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {METHOD_NAMES[r.methodId]?.[lang] ?? r.methodId}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {meta?.group === 'classical' ? L.classical : L.modern}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {r.parameters}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {r.ok && r.value !== null ? r.value.toFixed(10) : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {r.ok && r.empiricalError !== null ? r.empiricalError.toExponential(2) : '—'}
                      {r.ok && r.confidenceHalfWidth !== null
                        ? ` (±${r.confidenceHalfWidth.toExponential(1)})`
                        : ''}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {r.evaluationCount}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {r.elapsedMs.toFixed(2)} ms
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      {r.ok ? (
                        <span
                          className={
                            r.verificationStatus === 'verified'
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : r.verificationStatus === 'warning'
                                ? 'text-amber-700 dark:text-amber-400 font-medium'
                                : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {r.verificationStatus === 'verified'
                            ? L.statusVerified
                            : r.verificationStatus === 'warning'
                              ? L.statusWarning
                              : L.statusUnverified}
                          {r.relativeWarning ? ` · ${L.nearZeroRef}` : ''}
                        </span>
                      ) : (
                        <span className="text-rose-700 dark:text-rose-400">
                          ✕ {r.errorReason}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Weighted Gauss Quadratures */}
      <div className="lab-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {L.weightedTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{L.weightedSubtitle}</p>
          </div>
          <div className="flex items-end gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">f(x)</label>
              <input
                type="text"
                value={wExpr}
                spellCheck={false}
                onChange={(e) => setWExpr(e.target.value)}
                className="w-40 px-3 py-1.5 font-mono text-xs bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                {L.orderLabel}
              </label>
              <input
                type="number"
                min={2}
                max={48}
                value={wOrder}
                onChange={(e) => setWOrder(Math.max(2, Math.min(48, Number(e.target.value) || 8)))}
                className="w-20 px-2.5 py-1.5 font-mono text-xs bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {weightedResults.map((wr) => {
            const lim = WEIGHTED_LIMITS[wr.methodId];
            return (
              <div
                key={wr.methodId}
                className="border border-slate-200 dark:border-slate-800 rounded-md p-4 bg-slate-50/50 dark:bg-slate-950/50 space-y-2.5"
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {METHOD_NAMES[wr.methodId]?.[lang] ?? wr.methodId}
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-300 overflow-x-auto">
                  <MathFormula
                    latex={`\\int_{${lim.lo}}^{${lim.hi}} f(x)\\,${lim.weight}\\,dx`}
                  />
                </div>
                <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-50">
                  {wr.ok && wr.value !== null ? wr.value.toFixed(10) : '—'}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {wr.ok ? `n=${wr.order} · ${wr.elapsedMs.toFixed(2)} ms` : wr.errorReason}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
