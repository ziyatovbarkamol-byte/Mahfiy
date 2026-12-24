import { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { Language } from '../core/i18n/translations.ts';
import {
  optimizeSobolevNodesAndWeights,
  solveSobolevOptimal,
} from '../core/sobolev/sobolev.ts';
import { ScientificLineChart } from './ScientificLineChart.tsx';
import { PageHeader } from './PageHeader.tsx';

interface SobolevLabViewProps {
  lang: Language;
}

const INPUT_CLS =
  'w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500';

const LABELS = {
  uz: {
    title: 'Optimal Sobolev laboratoriyasi L₂⁽ᵐ⁾(0, 1)',
    subtitle:
      'Seminormali L₂⁽ᵐ⁾(0,1) fazo (to‘liq normali W₂ᵐ dan farqli!) da optimal og‘irliklar C_γ, ||ℓ|| normasi, Peano yadrosi K_m(t) va Riesz ekstremal funksiyasi u*(x).',
    orderM: 'Tartib m (1–5)',
    nodesCount: 'Tugunlar soni (N+1)',
    intervalA: 'Quyi chegara a',
    intervalB: 'Yuqori chegara b',
    customNodes: 'Tugunlar [0, 1] da (vergul bilan)',
    modeFixed: 'Berilgan tugunlarda optimal C_γ',
    modeOptimize: 'Tugun + og‘irlikni optimallashtirish',
    normLabel: 'Xato funksionali normasi ||ℓ||',
    peanoLabel: 'Peano yadrosi ||K_m||₂',
    peanoCheckWarn: '▲ Tekshiring',
    condLabel: 'Shartlanganlik κ∞',
    resLabel: 'Qoldiq ||Ax − b||∞',
    momentErr: 'Moment xatosi (P_{m−1})',
    trapCheckPass: '✓ m=1 teng qadam: trapetsiya formulasi va ||ℓ|| = h/√12 tasdiqlandi',
    initNorm: 'Boshlang‘ich ||ℓ||',
    optNorm: 'Optimallashtirilgan ||ℓ||',
    colIdx: 'β',
    colNodeUnit: 'x_β ∈ [0,1]',
    colNodeMap: 'x_β ∈ [a,b]',
    colWeight: 'C_β (masshtablangan)',
    extremalTitle: 'Ekstremal funksiya u*(x) (Riesz vakili)',
    peanoTitle: 'Peano yadrosi K_m(t)',
  },
  en: {
    title: 'Optimal Sobolev Laboratory L₂⁽ᵐ⁾(0, 1)',
    subtitle:
      'Computes optimal weights C_γ, error functional norm ||ℓ||, Peano kernel K_m(t), and Riesz extremal function u*(x) in the seminormed space L₂⁽ᵐ⁾(0,1) (distinct from full-norm W₂ᵐ).',
    orderM: 'Order m (1–5)',
    nodesCount: 'Nodes (N+1)',
    intervalA: 'Lower bound a',
    intervalB: 'Upper bound b',
    customNodes: 'Nodes on [0, 1] (comma-separated)',
    modeFixed: 'Optimal C_γ for Fixed Nodes',
    modeOptimize: 'Optimize Nodes & Weights Jointly',
    normLabel: 'Functional Norm ||ℓ||',
    peanoLabel: 'Peano Kernel ||K_m||₂',
    peanoCheckWarn: '▲ Check',
    condLabel: 'Condition κ∞',
    resLabel: 'Residual ||Ax − b||∞',
    momentErr: 'Moment Error (P_{m−1})',
    trapCheckPass: '✓ m=1 equidistant check: matches trapezoidal rule and ||ℓ|| = h/√12',
    initNorm: 'Initial ||ℓ||',
    optNorm: 'Optimized ||ℓ||',
    colIdx: 'β',
    colNodeUnit: 'x_β ∈ [0,1]',
    colNodeMap: 'x_β ∈ [a,b]',
    colWeight: 'C_β (scaled)',
    extremalTitle: 'Extremal Function u*(x) (Riesz Representer)',
    peanoTitle: 'Peano Kernel K_m(t)',
  },
  ru: {
    title: 'Оптимальная лаборатория Соболева L₂⁽ᵐ⁾(0, 1)',
    subtitle:
      'Вычисление оптимальных весов C_γ, нормы ||ℓ||, ядра Пеано K_m(t) и экстремальной функции Рисса u*(x) в полунормированном пространстве L₂⁽ᵐ⁾(0,1) (отдельно от полного W₂ᵐ).',
    orderM: 'Порядок m (1–5)',
    nodesCount: 'Число узлов (N+1)',
    intervalA: 'Нижний предел a',
    intervalB: 'Верхний предел b',
    customNodes: 'Узлы на [0, 1] (через запятую)',
    modeFixed: 'Оптимальные C_γ при заданных узлах',
    modeOptimize: 'Совместная оптимизация узлов и весов',
    normLabel: 'Норма функционала ||ℓ||',
    peanoLabel: 'Ядро Пеано ||K_m||₂',
    peanoCheckWarn: '▲ Проверьте',
    condLabel: 'Обусловленность κ∞',
    resLabel: 'Невязка ||Ax − b||∞',
    momentErr: 'Ошибка моментов (P_{m−1})',
    trapCheckPass: '✓ m=1 равномерные узлы: трапеция и ||ℓ|| = h/√12 подтверждены',
    initNorm: 'Исходная ||ℓ||',
    optNorm: 'Оптимизированная ||ℓ||',
    colIdx: 'β',
    colNodeUnit: 'x_β ∈ [0,1]',
    colNodeMap: 'x_β ∈ [a,b]',
    colWeight: 'C_β (масштаб.)',
    extremalTitle: 'Экстремальная функция u*(x) (представитель Рисса)',
    peanoTitle: 'Ядро Пеано K_m(t)',
  },
} as const;

export function SobolevLabView({ lang }: SobolevLabViewProps) {
  const L = LABELS[lang];
  const [m, setM] = useState(1);
  const [nodeCount, setNodeCount] = useState(5);
  const [a, setA] = useState(0);
  const [b, setB] = useState(1);
  const [optimizeNodes, setOptimizeNodes] = useState(false);
  const [customNodesStr, setCustomNodesStr] = useState('0, 0.25, 0.5, 0.75, 1');

  const rebuildUniform = (count: number) => {
    const c = Math.max(m, Math.min(21, Math.floor(count)));
    setNodeCount(c);
    const arr = Array.from({ length: c }, (_, i) => (c === 1 ? 0.5 : i / (c - 1)));
    setCustomNodesStr(arr.map((x) => Number(x.toFixed(4))).join(', '));
  };

  const handleManualNodesChange = (raw: string) => {
    setCustomNodesStr(raw);
    const parsedCount = raw
      .split(/[,;\s]+/)
      .map((s) => Number(s.trim()))
      .filter((v) => Number.isFinite(v)).length;
    if (parsedCount >= 1 && parsedCount <= 21) {
      setNodeCount(parsedCount);
    }
  };

  const result = useMemo(() => {
    const nodes = customNodesStr
      .split(/[,;\s]+/)
      .map((s) => Number(s.trim()))
      .filter((v) => Number.isFinite(v));
    if (optimizeNodes) {
      return optimizeSobolevNodesAndWeights(m, nodes, a, b);
    }
    return solveSobolevOptimal(m, nodes, a, b);
  }, [m, customNodesStr, a, b, optimizeNodes]);

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Sobolev · L₂⁽ᵐ⁾(0, 1) · m = 1..5"
        title={L.title}
        subtitle={L.subtitle}
        formula={String.raw`G(x)=\frac{|x|^{2m-1}}{2(2m-1)!}, \quad \|\ell\|=\|K_m\|_2`}
      />

      {/* Controls */}
      <div className="lab-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {L.orderM}
            </label>
            <select
              value={m}
              onChange={(e) => {
                const nextM = Number(e.target.value);
                setM(nextM);
                if (nodeCount < nextM) rebuildUniform(nextM + 1);
              }}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
            >
              {[1, 2, 3, 4, 5].map((val) => (
                <option key={val} value={val}>
                  m = {val}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {L.nodesCount}
            </label>
            <input
              type="number"
              min={m}
              max={21}
              value={nodeCount}
              onChange={(e) => rebuildUniform(Number(e.target.value) || m)}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {L.intervalA}
            </label>
            <input
              type="number"
              step="any"
              value={a}
              onChange={(e) => setA(Number(e.target.value))}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {L.intervalB}
            </label>
            <input
              type="number"
              step="any"
              value={b}
              onChange={(e) => setB(Number(e.target.value))}
              className={INPUT_CLS}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            {L.customNodes}
          </label>
          <input
            type="text"
            value={customNodesStr}
            spellCheck={false}
            onChange={(e) => handleManualNodesChange(e.target.value)}
            className={INPUT_CLS}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setOptimizeNodes(false)}
            className={`px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              !optimizeNodes
                ? 'bg-blue-900 text-white dark:bg-blue-600'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {L.modeFixed}
          </button>
          <button
            type="button"
            onClick={() => setOptimizeNodes(true)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              optimizeNodes
                ? 'bg-blue-900 text-white dark:bg-blue-600'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {L.modeOptimize}
          </button>
        </div>
      </div>

      {!result.ok ? (
        <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-lg p-5 text-sm text-rose-700 dark:text-rose-400 font-mono">
          ✕ {result.errorReason}
        </div>
      ) : (
        <>
          {/* Metrics */}
          <div className="lab-card rounded-xl overflow-hidden grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80">
            <div className="p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.normLabel}</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-50">
                {result.normMapped.toExponential(4)}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.peanoLabel}</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-50">
                {result.peanoL2Norm.toExponential(4)}
              </div>
              <div
                className={`text-[11px] font-medium ${
                  result.peanoMatchesNorm
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {result.peanoMatchesNorm ? '✓ ||ℓ|| = ||K||' : L.peanoCheckWarn}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.condLabel}</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-50">
                {result.conditionEstimate.toExponential(2)}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.resLabel}</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-50">
                {result.residualInf.toExponential(2)}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">{L.momentErr}</div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-50">
                {result.momentMaxError.toExponential(2)}
              </div>
            </div>
          </div>

          {result.trapezoidalCheck.applicable && result.trapezoidalCheck.matchesTrapezoidal && (
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-lg px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-300">
              {L.trapCheckPass} (h/√12 = {result.trapezoidalCheck.expectedNorm?.toExponential(4)})
            </div>
          )}

          {result.optimizedFromInitial && (
            <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg px-4 py-3 text-xs font-mono text-blue-900 dark:text-blue-300">
              {L.initNorm}: {result.optimizedFromInitial.initialNorm.toExponential(4)} → {L.optNorm}:{' '}
              {result.optimizedFromInitial.optimizedNorm.toExponential(4)} (
              -{result.optimizedFromInitial.improvementPercent.toFixed(2)}%)
            </div>
          )}

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ScientificLineChart
              title={L.extremalTitle}
              xLabel="x"
              yLabel="u*(x)"
              series={[
                { label: 'u*(x)', color: '#1e3a8a', points: result.extremalCurve },
              ]}
              exportName="sobolev-extremal"
            />
            <ScientificLineChart
              title={L.peanoTitle}
              xLabel="t"
              yLabel="K_m(t)"
              series={[
                { label: `K_${result.m}(t)`, color: '#0369a1', points: result.peanoCurve },
              ]}
              exportName="sobolev-peano"
            />
          </div>

          {/* Optimal Nodes & Weights Table */}
          <div className="lab-card rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">{L.colIdx}</th>
                    <th className="py-2.5 px-4 text-right">{L.colNodeUnit}</th>
                    <th className="py-2.5 px-4 text-right">{L.colNodeMap}</th>
                    <th className="py-2.5 px-4 text-right">{L.colWeight}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {result.nodesUnit.map((nu, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-4 text-slate-500 dark:text-slate-400">{idx}</td>
                      <td className="py-2 px-4 text-right">{nu.toFixed(8)}</td>
                      <td className="py-2 px-4 text-right">{result.nodesMapped[idx].toFixed(8)}</td>
                      <td className="py-2 px-4 text-right font-semibold text-slate-900 dark:text-slate-100">
                        {result.weightsMapped[idx].toFixed(10)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
