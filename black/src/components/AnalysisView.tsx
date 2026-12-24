import { useMemo, useState } from 'react';
import type { Language } from '../core/i18n/translations.ts';
import { runQuadratureMethod } from '../core/quadrature/methods.ts';
import { recommendMethods, type MethodRecommendation } from '../core/learning/selector.ts';
import type { ComputationRecord } from '../core/storage/index.ts';
import { ScientificLineChart } from './ScientificLineChart.tsx';
import { PageHeader } from './PageHeader.tsx';

interface AnalysisViewProps {
  lang: Language;
  mode: 'selection' | 'error' | 'visualization' | 'experiments';
  records: ComputationRecord[];
}

const INPUT_CLS =
  'w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500';

const UI = {
  uz: {
    exactOpt: 'Aniq qiymat (ixtiyoriy)',
    verifiedHistory: 'Tasdiqlangan tarix',
    activeScorer: 'Faol baholovchi',
    learnedModel: 'O‘qitilgan model',
    ruleBaseline: 'Qoidalar bazasi',
    oscCount: 'Tebranishlar soni',
    rollback: 'Qaytarish nazorati',
    allowLearned: 'O‘qitilgan modelga ruxsat',
    historyMatch: 'Bazada tasdiqlangan mos yozuv topildi',
    trapOrder: 'Trapetsiya kuzatilgan tartibi p',
    midOrder: 'O‘rta nuqta kuzatilgan tartibi p',
    simpOrder: 'Simpson 1/3 kuzatilgan tartibi p',
    logLogTitle: 'Log-Log xato grafigi (N bo‘yicha)',
    runtimeTitle: 'Hisoblash vaqti vs N (Trapetsiya)',
    colTestFn: 'Test funksiyasi',
    colExact: 'Aniq qiymat',
    colTrapErr: 'Trap (N=64) xato',
    colGlErr: 'Gauss-L (16) xato',
    colTsErr: 'Tanh-Sinh xato',
    rejected: 'rad etildi',
    holdoutNote: 'Holdout tekshiruvi',
    elapsedMs: 'Vaqt (ms)',
  },
  en: {
    exactOpt: 'Exact value (optional)',
    verifiedHistory: 'Verified history',
    activeScorer: 'Active scorer',
    learnedModel: 'Learned model',
    ruleBaseline: 'Rule baseline',
    oscCount: 'Oscillation count',
    rollback: 'Rollback control',
    allowLearned: 'Allow learned model',
    historyMatch: 'Found verified match in history',
    trapOrder: 'Trapezoidal observed order p',
    midOrder: 'Midpoint observed order p',
    simpOrder: 'Simpson 1/3 observed order p',
    logLogTitle: 'Log-Log Error vs N',
    runtimeTitle: 'Runtime vs N (Trapezoidal)',
    colTestFn: 'Test Function',
    colExact: 'Exact',
    colTrapErr: 'Trap (N=64) Err',
    colGlErr: 'Gauss-L (16) Err',
    colTsErr: 'Tanh-Sinh Err',
    rejected: 'rejected',
    holdoutNote: 'Holdout check',
    elapsedMs: 'Elapsed (ms)',
  },
  ru: {
    exactOpt: 'Точное значение (опц.)',
    verifiedHistory: 'Проверенная история',
    activeScorer: 'Активный скорер',
    learnedModel: 'Обученная модель',
    ruleBaseline: 'Базовые правила',
    oscCount: 'Число колебаний',
    rollback: 'Контроль отката',
    allowLearned: 'Разрешить обуч. модель',
    historyMatch: 'Найдено проверенное совпадение в базе',
    trapOrder: 'Наблюдаемый порядок трапеций p',
    midOrder: 'Наблюдаемый порядок сред. прямоуг. p',
    simpOrder: 'Наблюдаемый порядок Симпсона 1/3 p',
    logLogTitle: 'Log-Log ошибка от N',
    runtimeTitle: 'Время расчёта от N (трапеции)',
    colTestFn: 'Тестовая функция',
    colExact: 'Точно',
    colTrapErr: 'Трап. (N=64) ош.',
    colGlErr: 'Гаусс-Л (16) ош.',
    colTsErr: 'Tanh-Sinh ош.',
    rejected: 'отклонено',
    holdoutNote: 'Holdout-проверка',
    elapsedMs: 'Время (мс)',
  },
} as const;

const REASON_LABELS: Record<MethodRecommendation['reasonKey'], Record<Language, string>> = {
  endpoint_tanh_sinh: {
    uz: 'Chegarada singulyarlik aniqlandi; qo‘sh-eksponensial almashtirish chegarani chetlab o‘tadi.',
    en: 'Endpoint singularity detected; double-exponential transform avoids boundary blow-up.',
    ru: 'Обнаружена особенность на границе; двойная экспонента обходит расходимость.',
  },
  endpoint_gauss: {
    uz: 'Ochiq ichki tugunlar maxsus chegaraviy nuqtalarga tegmaydi.',
    en: 'Open interior nodes avoid evaluating directly at singular endpoints.',
    ru: 'Внутренние узлы избегают вычисления в особых граничных точках.',
  },
  endpoint_midpoint: {
    uz: 'O‘rta nuqta usuli chegara nuqtalarini hisoblamaydi.',
    en: 'Open midpoint rule avoids endpoint evaluations.',
    ru: 'Метод средних прямоугольников не обращается к границам отрезка.',
  },
  osc_adaptive: {
    uz: 'Yuqori tebranish; adaptiv bo‘linish ekstremumlarni aniqlik bilan qamrab oladi.',
    en: 'High oscillation detected; adaptive subdivision resolves peaks accurately.',
    ru: 'Высокая осцилляция; адаптивное разбиение точно разрешает пики.',
  },
  osc_gauss: {
    uz: 'Har bir baholash uchun yuqori algebraik aniqlik.',
    en: 'High algebraic precision per function evaluation.',
    ru: 'Высокая алгебраическая точность на одно вычисление.',
  },
  osc_clenshaw: {
    uz: 'Chebyshev tugunlari silliq tebranishlarni spektral aniqlikda ushlaydi.',
    en: 'Spectral Chebyshev nodes capture smooth oscillations efficiently.',
    ru: 'Спектральные узлы Чебышёва эффективно описывают гладкие колебания.',
  },
  poly_gauss: {
    uz: 'Silliq ko‘phadga o‘xshash funksiya; 2n−1 darajagacha aniq.',
    en: 'Smooth polynomial-like integrand; exact up to degree 2n−1.',
    ru: 'Гладкая полиномиальная функция; точна до степени 2n−1.',
  },
  poly_romberg: {
    uz: 'Richardson ekstrapolyatsiyasi bilan eksponensial yaqinlashish.',
    en: 'Exponential convergence on smooth functions via Richardson extrapolation.',
    ru: 'Экспоненциальная сходимость через экстраполяцию Ричардсона.',
  },
  poly_simpson: {
    uz: 'O(h⁴) aniqlikdagi oddiy klassik formula.',
    en: 'Simple classical rule with O(h⁴) accuracy.',
    ru: 'Простая классическая формула с точностью O(h⁴).',
  },
  smooth_gauss: {
    uz: 'Cheklangan oraliqda silliq funksiya; minimal tugunlar yetarli.',
    en: 'Smooth integrand on bounded interval; minimal evaluations needed.',
    ru: 'Гладкая функция на конечном отрезке; требуется минимум узлов.',
  },
  smooth_clenshaw: {
    uz: 'Silliq funksiyalarda Chebyshev tugunlari bilan yuqori aniqlik.',
    en: 'High accuracy via Chebyshev nodes on smooth integrands.',
    ru: 'Высокая точность на узлах Чебышёва для гладких функций.',
  },
  smooth_romberg: {
    uz: 'Hosilalar chegaralangan bo‘lsa tez ekstrapolyatsiya.',
    en: 'Fast extrapolation when derivatives are bounded.',
    ru: 'Быстрая экстраполяция при ограниченных производных.',
  },
};

const QUICK_PRESETS = [
  { label: 'exp(x) [0,1]', expr: 'exp(x)', a: '0', b: '1', exact: String(Math.E - 1) },
  { label: '1/(1+x²) [0,1]', expr: '1/(1+x^2)', a: '0', b: '1', exact: String(Math.PI / 4) },
  { label: 'sin(20x) [0,1]', expr: 'sin(20*x)', a: '0', b: '1', exact: String((1 - Math.cos(20)) / 20) },
  { label: '1/√x [0,1]', expr: '1/sqrt(x)', a: '0', b: '1', exact: '2' },
];

const BATCH_SUITE = [
  { name: '1', expr: '1', a: '0', b: '1', exact: 1 },
  { name: 'x', expr: 'x', a: '0', b: '1', exact: 0.5 },
  { name: 'x^2', expr: 'x^2', a: '0', b: '1', exact: 1 / 3 },
  { name: 'x^3', expr: 'x^3', a: '0', b: '1', exact: 0.25 },
  { name: 'x^5', expr: 'x^5', a: '0', b: '1', exact: 1 / 6 },
  { name: 'exp(x)', expr: 'exp(x)', a: '0', b: '1', exact: Math.E - 1 },
  { name: 'sin(x)', expr: 'sin(x)', a: '0', b: '1', exact: 1 - Math.cos(1) },
  { name: 'cos(x)', expr: 'cos(x)', a: '0', b: '1', exact: Math.sin(1) },
  { name: 'ln(1+x^2)', expr: 'ln(1+x^2)', a: '0', b: '1', exact: Math.log(2) - 2 + Math.PI / 2 },
  { name: '1/(1+x^2)', expr: '1/(1+x^2)', a: '0', b: '1', exact: Math.PI / 4 },
  { name: 'exp(-x^2)', expr: 'exp(-x^2)', a: '0', b: '1', exact: null },
  { name: 'sqrt(x)', expr: 'sqrt(x)', a: '0', b: '1', exact: 2 / 3 },
  { name: '1/sqrt(x)', expr: '1/sqrt(x)', a: '0', b: '1', exact: 2 },
  { name: 'sin(20x)', expr: 'sin(20*x)', a: '0', b: '1', exact: (1 - Math.cos(20)) / 20 },
  { name: 'sin(100x)', expr: 'sin(100*x)', a: '0', b: '1', exact: (1 - Math.cos(100)) / 100 },
  { name: 'sin(500x)', expr: 'sin(500*x)', a: '0', b: '1', exact: (1 - Math.cos(500)) / 500 },
];

export function AnalysisView({ lang, mode, records }: AnalysisViewProps) {
  const L = UI[lang];
  const [expr, setExpr] = useState('exp(x)');
  const [a, setA] = useState('0');
  const [b, setB] = useState('1');
  const [exactStr, setExactStr] = useState(String(Math.E - 1));
  const [useLearned, setUseLearned] = useState(true);

  const exactVal = exactStr.trim() === '' ? null : Number(exactStr);

  // Convergence study across N for Trapezoidal, Midpoint, Simpson 1/3
  const convergence = useMemo(() => {
    const ns = [4, 8, 16, 32, 64, 128, 256];
    const trapErr: Array<{ x: number; y: number }> = [];
    const midErr: Array<{ x: number; y: number }> = [];
    const simpErr: Array<{ x: number; y: number }> = [];
    const timeTrap: Array<{ x: number; y: number }> = [];

    for (const n of ns) {
      const rt = runQuadratureMethod('trapezoidal', expr, a, b, n, exactVal);
      const rm = runQuadratureMethod('midpoint', expr, a, b, n, exactVal);
      const rs = runQuadratureMethod('simpson_13', expr, a, b, n, exactVal);
      if (rt.ok && rt.empiricalError !== null && rt.empiricalError > 0) {
        trapErr.push({ x: n, y: rt.empiricalError });
      }
      if (rt.ok) {
        timeTrap.push({ x: n, y: Math.max(0.005, rt.elapsedMs) });
      }
      if (rm.ok && rm.empiricalError !== null && rm.empiricalError > 0) {
        midErr.push({ x: n, y: rm.empiricalError });
      }
      if (rs.ok && rs.empiricalError !== null && rs.empiricalError > 0) {
        simpErr.push({ x: n, y: rs.empiricalError });
      }
    }

    const calcOrder = (pts: Array<{ x: number; y: number }>): number | null => {
      if (pts.length < 2) return null;
      const p1 = pts[pts.length - 2];
      const p2 = pts[pts.length - 1];
      if (p1.y <= 1e-14 || p2.y <= 1e-14) return null;
      return Math.log(p1.y / p2.y) / Math.log(p2.x / p1.x);
    };

    return {
      trapErr,
      midErr,
      simpErr,
      timeTrap,
      trapOrder: calcOrder(trapErr),
      midOrder: calcOrder(midErr),
      simpOrder: calcOrder(simpErr),
    };
  }, [expr, a, b, exactVal]);

  // Automatic method recommendation & self-learning status
  const selection = useMemo(
    () => recommendMethods(expr, a, b, records, useLearned),
    [expr, a, b, records, useLearned],
  );

  // Batch experiments table
  const batchResults = useMemo(() => {
    if (mode !== 'experiments') return [];
    return BATCH_SUITE.map((item) => {
      const trap = runQuadratureMethod('trapezoidal', item.expr, item.a, item.b, 64, item.exact);
      const gl = runQuadratureMethod('gauss_legendre', item.expr, item.a, item.b, 16, item.exact);
      const ts = runQuadratureMethod('tanh_sinh', item.expr, item.a, item.b, 6, item.exact);
      return { item, trap, gl, ts };
    });
  }, [mode]);

  const title =
    mode === 'selection'
      ? lang === 'uz'
        ? 'Avtomatik usul tanlash va o‘zini o‘qitish'
        : lang === 'ru'
          ? 'Автовыбор метода и самообучение'
          : 'Automatic Method Selection & Learning'
      : mode === 'experiments'
        ? lang === 'uz'
          ? 'Majburiy test funksiyalari bo‘yicha tajribalar'
          : lang === 'ru'
            ? 'Эксперименты на обязательных тестах'
            : 'Batch Benchmark Experiments'
        : mode === 'visualization'
          ? lang === 'uz'
            ? 'Yaqinlashish va unumdorlik vizualizatsiyasi'
            : lang === 'ru'
              ? 'Визуализация сходимости и времени'
              : 'Convergence & Timing Visualization'
          : lang === 'uz'
            ? 'Xato tahlili va yaqinlashish tartibi'
            : lang === 'ru'
              ? 'Анализ ошибок и порядок сходимости'
              : 'Error Analysis & Convergence Order';

  return (
    <div className="space-y-8">
      <PageHeader
        kicker={
          mode === 'selection'
            ? 'Holdout 70/30 · Adaptive Ranking'
            : mode === 'experiments'
              ? '16 Mandatory Benchmark Integrals'
              : 'Convergence Order · O(hᵖ)'
        }
        title={title}
      />

      {/* Shared expression bar (non-batch modes) */}
      {mode !== 'experiments' && (
        <div className="lab-card rounded-xl p-5 sm:p-6 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                f(x)
              </label>
              <input
                type="text"
                value={expr}
                spellCheck={false}
                onChange={(e) => {
                  setExpr(e.target.value);
                  setExactStr('');
                }}
                className={INPUT_CLS}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                a
              </label>
              <input
                type="text"
                value={a}
                spellCheck={false}
                onChange={(e) => setA(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                b
              </label>
              <input
                type="text"
                value={b}
                spellCheck={false}
                onChange={(e) => setB(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {L.exactOpt}
              </label>
              <input
                type="text"
                value={exactStr}
                spellCheck={false}
                onChange={(e) => setExactStr(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setExpr(p.expr);
                  setA(p.a);
                  setB(p.b);
                  setExactStr(p.exact);
                }}
                className={`px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer ${
                  expr === p.expr && a === p.a && b === p.b
                    ? 'bg-blue-900 text-white dark:bg-blue-600'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Method Selection & Self-Learning */}
      {mode === 'selection' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="lab-card rounded-xl p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.verifiedHistory}</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
                {selection.learningStatus.verifiedCount}
              </div>
              {selection.learningStatus.baselineScore !== null &&
                selection.learningStatus.learnedScore !== null && (
                  <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {L.holdoutNote}: {selection.learningStatus.baselineScore} →{' '}
                    {selection.learningStatus.learnedScore}
                  </div>
                )}
            </div>
            <div className="lab-card rounded-xl p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.activeScorer}</div>
              <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {selection.learningStatus.useLearned ? L.learnedModel : L.ruleBaseline}
              </div>
            </div>
            <div className="lab-card rounded-xl p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.oscCount}</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
                {selection.features?.oscillationCount ?? '—'}
              </div>
            </div>
            <div className="lab-card rounded-xl p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.rollback}</div>
              <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useLearned}
                  onChange={(e) => setUseLearned(e.target.checked)}
                  className="accent-blue-800 dark:accent-blue-500"
                />
                {L.allowLearned}
              </label>
            </div>
          </div>

          {selection.exactMatchInHistory && (
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-lg p-4 text-xs font-mono text-emerald-900 dark:text-emerald-300">
              ✓ {L.historyMatch}: {selection.exactMatchInHistory.expressionRaw} [
              {selection.exactMatchInHistory.lowerBoundRaw},{' '}
              {selection.exactMatchInHistory.upperBoundRaw}] ={' '}
              {selection.exactMatchInHistory.resultValue.toFixed(10)}
            </div>
          )}

          <div className="lab-card rounded-xl divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {selection.recommendations.map((rec, i) => (
              <div
                key={rec.methodId}
                className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {i + 1}. {rec.methodId.replace(/_/g, ' ')}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {REASON_LABELS[rec.reasonKey][lang]}
                  </p>
                </div>
                <div className="font-mono text-xs text-right shrink-0">
                  {rec.verifiedRun && rec.verifiedRun.ok && rec.verifiedRun.value !== null ? (
                    <>
                      <div className="text-slate-900 dark:text-slate-100 font-semibold tabular-nums">
                        I ≈ {rec.verifiedRun.value.toFixed(10)}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                        err: {rec.verifiedRun.empiricalError?.toExponential(2) ?? '—'} ·{' '}
                        {rec.verifiedRun.elapsedMs.toFixed(2)} ms
                      </div>
                    </>
                  ) : (
                    <span className="text-rose-600 dark:text-rose-400">
                      {rec.verifiedRun?.errorReason}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error Analysis & Visualization */}
      {(mode === 'error' || mode === 'visualization') && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="lab-card rounded-xl p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.trapOrder}</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
                {convergence.trapOrder !== null ? convergence.trapOrder.toFixed(2) : '—'}
              </div>
            </div>
            <div className="lab-card rounded-xl p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.midOrder}</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
                {convergence.midOrder !== null ? convergence.midOrder.toFixed(2) : '—'}
              </div>
            </div>
            <div className="lab-card rounded-xl p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.simpOrder}</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
                {convergence.simpOrder !== null ? convergence.simpOrder.toFixed(2) : '—'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ScientificLineChart
              title={L.logLogTitle}
              xLabel="N"
              yLabel="|Error|"
              logX
              logY
              series={[
                { label: 'Trapezoidal', color: '#1e3a8a', points: convergence.trapErr },
                { label: 'Midpoint', color: '#0369a1', dashed: true, points: convergence.midErr },
                { label: 'Simpson 1/3', color: '#059669', points: convergence.simpErr },
              ]}
              exportName="error-convergence-loglog"
            />
            <ScientificLineChart
              title={L.runtimeTitle}
              xLabel="N"
              yLabel={L.elapsedMs}
              series={[{ label: L.elapsedMs, color: '#b45309', points: convergence.timeTrap }]}
              exportName="runtime-vs-n"
            />
          </div>
        </div>
      )}

      {/* Batch Experiments */}
      {mode === 'experiments' && (
        <div className="lab-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">{L.colTestFn}</th>
                  <th className="py-3 px-3 text-right">{L.colExact}</th>
                  <th className="py-3 px-3 text-right">{L.colTrapErr}</th>
                  <th className="py-3 px-3 text-right">{L.colGlErr}</th>
                  <th className="py-3 px-4 text-right">{L.colTsErr}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {batchResults.map(({ item, trap, gl, ts }) => (
                  <tr key={item.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      {item.name} [{item.a}, {item.b}]
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400">
                      {item.exact !== null ? item.exact.toFixed(6) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {trap.ok && trap.empiricalError !== null ? (
                        trap.empiricalError.toExponential(2)
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400">{L.rejected}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {gl.ok && gl.empiricalError !== null ? (
                        gl.empiricalError.toExponential(2)
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400">{L.rejected}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {ts.ok && ts.empiricalError !== null ? (
                        ts.empiricalError.toExponential(2)
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400">{L.rejected}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
