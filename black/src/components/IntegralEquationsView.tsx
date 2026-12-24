import { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import type { Language } from '../core/i18n/translations.ts';
import {
  solveFredholm1Tikhonov,
  solveFredholm2,
  solveNonlinearVolterra,
  solveVolterra2,
  type EquationType,
  type SolutionStatus,
} from '../core/equations/integralEquations.ts';
import { ScientificLineChart } from './ScientificLineChart.tsx';
import { PageHeader } from './PageHeader.tsx';

interface IntegralEquationsViewProps {
  lang: Language;
}

const INPUT_CLS =
  'w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500';

const UI = {
  uz: {
    title: 'Integral tenglamalar laboratoriyasi',
    subtitle:
      'Fredholm II tur (Nyström, Picard, kollokatsiya, Galyorkin), Volterra II tur, Fredholm I tur (Tixonov) va chiziqsiz Volterra tenglamalarini yechish.',
    type: 'Tenglama turi',
    exactOpt: 'u_aniq(x) (ixtiyoriy)',
    solve: 'Yechish',
    disclaimer:
      'Eslatma: Diskret sistema xulosasi uzluksiz tenglama uchun qat’iy isbot emas; barqarorlik N va 2N da tekshiriladi.',
    colMethod: 'Usul',
    colResidual: 'Qoldiq',
    colExactErr: 'Aniq xato',
    colTime: 'Vaqt',
    colNote: 'Izoh',
    solutionPlot: 'Yechim grafigi u(x)',
    detPlot: 'det(I − λA) funksiyasi λ bo‘yicha',
    linePlot: '1-rang geometrik talqini (kesishuvchi / parallel / ustma-ust)',
    typeF2: 'Fredholm II tur',
    typeV2: 'Volterra II tur',
    typeF1: 'Fredholm I tur (Tixonov)',
    typeNL: 'Chiziqsiz Volterra',
  },
  en: {
    title: 'Integral Equations Laboratory',
    subtitle:
      'Fredholm 2nd kind (Nyström, Picard, collocation, Galerkin), Volterra 2nd kind, Fredholm 1st kind (Tikhonov), and nonlinear Volterra equations.',
    type: 'Equation Type',
    exactOpt: 'u_exact(x) (optional)',
    solve: 'Solve',
    disclaimer:
      'Disclaimer: Conclusions from a finite discrete system do not prove uniqueness/existence for the continuous equation; stability is checked across N and 2N.',
    colMethod: 'Method',
    colResidual: 'Residual',
    colExactErr: 'Exact Err',
    colTime: 'Time',
    colNote: 'Note',
    solutionPlot: 'Solution u(x)',
    detPlot: 'det(I − λA) vs λ',
    linePlot: 'Rank-1 Geometric Interpretation (Intersecting / Parallel / Coincident)',
    typeF2: 'Fredholm II',
    typeV2: 'Volterra II',
    typeF1: 'Fredholm I (Tikhonov)',
    typeNL: 'Nonlinear Volterra',
  },
  ru: {
    title: 'Лаборатория интегральных уравнений',
    subtitle:
      'Фредгольм II рода (Нистрём, Пикар, коллокация, Галёркин), Вольтерра II рода, Фредгольм I рода (Тихонов) и нелинейные уравнения.',
    type: 'Тип уравнения',
    exactOpt: 'u_точн(x) (опц.)',
    solve: 'Решить',
    disclaimer:
      'Примечание: вывод по дискретной системе не является строгим доказательством для непрерывного уравнения; устойчивость проверяется на N и 2N.',
    colMethod: 'Метод',
    colResidual: 'Невязка',
    colExactErr: 'Точная ошибка',
    colTime: 'Время',
    colNote: 'Примечание',
    solutionPlot: 'Решение u(x)',
    detPlot: 'det(I − λA) от λ',
    linePlot: 'Геометрия ранга 1 (пересечение / параллельность / совпадение)',
    typeF2: 'Фредгольм II рода',
    typeV2: 'Вольтерра II рода',
    typeF1: 'Фредгольм I рода (Тихонов)',
    typeNL: 'Нелинейное Вольтерры',
  },
} as const;

const PRESETS: Array<{
  id: string;
  label: Record<Language, string>;
  type: EquationType;
  fExpr: string;
  kExpr: string;
  phiExpr?: string;
  lambda: number;
  a: number;
  b: number;
  exactExpr?: string;
  alpha?: number;
}> = [
  {
    id: 'f2_unique',
    label: {
      uz: 'u = x + ∫₀¹ x·t·u dt → 1.5x',
      en: 'u = x + ∫₀¹ x·t·u dt → 1.5x',
      ru: 'u = x + ∫₀¹ x·t·u dt → 1.5x',
    },
    type: 'fredholm_2',
    fExpr: 'x',
    kExpr: 'x*t',
    lambda: 1,
    a: 0,
    b: 1,
    exactExpr: '1.5*x',
  },
  {
    id: 'f2_none',
    label: {
      uz: 'u = x + 3∫₀¹ x·t·u dt → yechim yo‘q',
      en: 'u = x + 3∫₀¹ x·t·u dt → no solution',
      ru: 'u = x + 3∫₀¹ x·t·u dt → нет решения',
    },
    type: 'fredholm_2',
    fExpr: 'x',
    kExpr: 'x*t',
    lambda: 3,
    a: 0,
    b: 1,
  },
  {
    id: 'f2_infinite',
    label: {
      uz: 'u = 3∫₀¹ x·t·u dt → Cx (cheksiz)',
      en: 'u = 3∫₀¹ x·t·u dt → Cx (infinite)',
      ru: 'u = 3∫₀¹ x·t·u dt → Cx (беск. много)',
    },
    type: 'fredholm_2',
    fExpr: '0',
    kExpr: 'x*t',
    lambda: 3,
    a: 0,
    b: 1,
  },
  {
    id: 'v2_exp',
    label: {
      uz: 'Volterra: u = 1 + ∫₀ˣ u dt → eˣ',
      en: 'Volterra: u = 1 + ∫₀ˣ u dt → eˣ',
      ru: 'Вольтерра: u = 1 + ∫₀ˣ u dt → eˣ',
    },
    type: 'volterra_2',
    fExpr: '1',
    kExpr: '1',
    lambda: 1,
    a: 0,
    b: 1,
    exactExpr: 'exp(x)',
  },
  {
    id: 'f1_tikh',
    label: {
      uz: 'Fredholm I: ∫₀¹ e^(xt) u dt = (eˣ−1)/x',
      en: 'Fredholm I: ∫₀¹ e^(xt) u dt = (eˣ−1)/x',
      ru: 'Фредгольм I: ∫₀¹ e^(xt) u dt = (eˣ−1)/x',
    },
    type: 'fredholm_1',
    fExpr: '(exp(x)-1)/x',
    kExpr: 'exp(x*t)',
    lambda: 1,
    a: 0,
    b: 1,
    alpha: 1e-4,
  },
  {
    id: 'nl_blowup',
    label: {
      uz: 'Chiziqsiz: u = 1 + ∫₀ˣ u² dt → portlash',
      en: 'Nonlinear: u = 1 + ∫₀ˣ u² dt → blow-up',
      ru: 'Нелин.: u = 1 + ∫₀ˣ u² dt → взрыв',
    },
    type: 'nonlinear_volterra',
    fExpr: '1',
    kExpr: '1',
    phiExpr: 'u^2',
    lambda: 1,
    a: 0,
    b: 1,
  },
];

function statusLabel(status: SolutionStatus, lang: Language): { text: string; cls: string } {
  const map: Record<SolutionStatus, Record<Language, string>> = {
    unique: {
      uz: '✓ Yagona yechim',
      en: '✓ Unique solution',
      ru: '✓ Единственное решение',
    },
    infinite: {
      uz: '▲ Cheksiz ko‘p yechim',
      en: '▲ Infinitely many solutions',
      ru: '▲ Бесконечно много решений',
    },
    no_solution: {
      uz: '✕ Yechim yo‘q',
      en: '✕ No solution',
      ru: '✕ Решений нет',
    },
    undetermined: {
      uz: '○ Aniqlab bo‘lmadi / nokorrekt',
      en: '○ Undetermined / ill-posed',
      ru: '○ Не определено / некорректно',
    },
  };
  const cls =
    status === 'unique'
      ? 'text-emerald-700 dark:text-emerald-400'
      : status === 'infinite'
        ? 'text-amber-700 dark:text-amber-400'
        : status === 'no_solution'
          ? 'text-rose-700 dark:text-rose-400'
          : 'text-slate-600 dark:text-slate-400';
  return { text: map[status][lang], cls };
}

export function IntegralEquationsView({ lang }: IntegralEquationsViewProps) {
  const L = UI[lang];
  const [eqType, setEqType] = useState<EquationType>('fredholm_2');
  const [fExpr, setFExpr] = useState('x');
  const [kExpr, setKExpr] = useState('x*t');
  const [phiExpr, setPhiExpr] = useState('u^2');
  const [lambda, setLambda] = useState(1);
  const [a, setA] = useState(0);
  const [b, setB] = useState(1);
  const [n, setN] = useState(16);
  const [alpha, setAlpha] = useState(1e-3);
  const [exactExpr, setExactExpr] = useState('1.5*x');
  const [activePreset, setActivePreset] = useState<string>('f2_unique');
  const [nonce, setNonce] = useState(0);

  const loadPreset = (p: (typeof PRESETS)[number]) => {
    setActivePreset(p.id);
    setEqType(p.type);
    setFExpr(p.fExpr);
    setKExpr(p.kExpr);
    if (p.phiExpr) setPhiExpr(p.phiExpr);
    setLambda(p.lambda);
    setA(p.a);
    setB(p.b);
    setExactExpr(p.exactExpr ?? '');
    if (p.alpha) setAlpha(p.alpha);
    setNonce((x) => x + 1);
  };

  const report = useMemo(() => {
    void nonce;
    if (eqType === 'fredholm_2') {
      return solveFredholm2({ fExpr, kExpr, lambda, a, b, n, exactExpr });
    }
    if (eqType === 'volterra_2') {
      return solveVolterra2({ fExpr, kExpr, lambda, a, b, n: Math.max(24, n), exactExpr });
    }
    if (eqType === 'fredholm_1') {
      return solveFredholm1Tikhonov({ fExpr, kExpr, a, b, n, alpha });
    }
    return solveNonlinearVolterra({ fExpr, nonlinExpr: phiExpr, lambda, a, b, n: Math.max(32, n) });
  }, [eqType, fExpr, kExpr, phiExpr, lambda, a, b, n, alpha, exactExpr, nonce]);

  const equationLatex = useMemo(() => {
    if (eqType === 'fredholm_2') {
      return String.raw`u(x) = f(x) + \lambda \int_{${a}}^{${b}} K(x,t)\,u(t)\,dt`;
    }
    if (eqType === 'volterra_2') {
      return String.raw`u(x) = f(x) + \lambda \int_{${a}}^{x} K(x,t)\,u(t)\,dt`;
    }
    if (eqType === 'fredholm_1') {
      return String.raw`\int_{${a}}^{${b}} K(x,t)\,u(t)\,dt = f(x), \quad (A^T A + \alpha I)u = A^T f`;
    }
    return String.raw`u(x) = f(x) + \lambda \int_{${a}}^{x} \Phi(u(t))\,dt`;
  }, [eqType, a, b]);

  const st = statusLabel(report.status, lang);
  const primaryCurve =
    report.outcomes.find((o) => o.ok && o.solutionCurve.length > 0)?.solutionCurve ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Fredholm · Volterra · Tikhonov"
        title={L.title}
        subtitle={L.subtitle}
        formula={equationLatex}
      />

      {/* Presets */}
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => loadPreset(p)}
            className={`px-3 py-1.5 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
              activePreset === p.id
                ? 'bg-blue-900 text-white border-blue-900 dark:bg-blue-600 dark:border-blue-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {p.label[lang]}
          </button>
        ))}
      </div>

      {/* Manual Equation Input */}
      <div className="lab-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {L.type}
            </label>
            <select
              value={eqType}
              onChange={(e) => {
                setEqType(e.target.value as EquationType);
                setActivePreset('custom');
              }}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
            >
              <option value="fredholm_2">{L.typeF2}</option>
              <option value="volterra_2">{L.typeV2}</option>
              <option value="fredholm_1">{L.typeF1}</option>
              <option value="nonlinear_volterra">{L.typeNL}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              f(x)
            </label>
            <input
              type="text"
              value={fExpr}
              spellCheck={false}
              onChange={(e) => {
                setFExpr(e.target.value);
                setActivePreset('custom');
              }}
              className={INPUT_CLS}
            />
          </div>
          {eqType === 'nonlinear_volterra' ? (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Φ(u)
              </label>
              <input
                type="text"
                value={phiExpr}
                spellCheck={false}
                onChange={(e) => {
                  setPhiExpr(e.target.value);
                  setActivePreset('custom');
                }}
                className={INPUT_CLS}
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                K(x, t)
              </label>
              <input
                type="text"
                value={kExpr}
                spellCheck={false}
                onChange={(e) => {
                  setKExpr(e.target.value);
                  setActivePreset('custom');
                }}
                className={INPUT_CLS}
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {eqType === 'fredholm_1' ? 'α' : 'λ'}
              </label>
              <input
                type="number"
                step="any"
                value={eqType === 'fredholm_1' ? alpha : lambda}
                onChange={(e) =>
                  eqType === 'fredholm_1'
                    ? setAlpha(Number(e.target.value))
                    : setLambda(Number(e.target.value))
                }
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                N
              </label>
              <input
                type="number"
                min={4}
                max={200}
                value={n}
                onChange={(e) => setN(Number(e.target.value) || 16)}
                className={INPUT_CLS}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">a</label>
              <input
                type="number"
                step="any"
                value={a}
                onChange={(e) => setA(Number(e.target.value))}
                className="w-20 px-2.5 py-1.5 font-mono text-xs bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">b</label>
              <input
                type="number"
                step="any"
                value={b}
                onChange={(e) => setB(Number(e.target.value))}
                className="w-20 px-2.5 py-1.5 font-mono text-xs bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                {L.exactOpt}
              </label>
              <input
                type="text"
                value={exactExpr}
                spellCheck={false}
                onChange={(e) => setExactExpr(e.target.value)}
                className="w-40 px-2.5 py-1.5 font-mono text-xs bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-blue-500"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setNonce((x) => x + 1)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4" />
            {L.solve}
          </button>
        </div>
      </div>

      {/* Status Card */}
      <div className="lab-card rounded-xl p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={`text-base font-semibold ${st.cls}`}>{st.text}</div>
          {report.determinantN !== null && (
            <div className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              det(N={report.n}) = {report.determinantN.toExponential(4)}
              {report.determinant2N !== null
                ? ` · det(2N=${report.nRefined}) = ${report.determinant2N.toExponential(4)}`
                : ''}
            </div>
          )}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{L.disclaimer}</p>
      </div>

      {/* Methods Outcome Table */}
      <div className="lab-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">{L.colMethod}</th>
                <th className="py-3 px-3 text-right">{L.colResidual}</th>
                <th className="py-3 px-3 text-right">κ∞</th>
                <th className="py-3 px-3 text-right">{L.colExactErr}</th>
                <th className="py-3 px-3 text-right">{L.colTime}</th>
                <th className="py-3 px-4">{L.colNote}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {report.outcomes.map((o) => (
                <tr key={o.methodName} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {o.methodName}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                    {o.residualInf !== null ? o.residualInf.toExponential(2) : '—'}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                    {o.conditionEstimate !== null && Number.isFinite(o.conditionEstimate)
                      ? o.conditionEstimate.toExponential(2)
                      : '∞'}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                    {o.exactErrorInf !== null ? o.exactErrorInf.toExponential(2) : '—'}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                    {o.elapsedMs.toFixed(2)} ms
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                    {o.ok ? o.note : `✕ ${o.errorReason}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {primaryCurve.length > 1 && (
          <ScientificLineChart
            title={L.solutionPlot}
            xLabel="x"
            yLabel="u(x)"
            series={[{ label: 'u(x)', color: '#1e3a8a', points: primaryCurve }]}
            exportName="integral-eq-solution"
          />
        )}

        {report.detCurve.length > 1 && (
          <ScientificLineChart
            title={L.detPlot}
            xLabel="λ"
            yLabel="det(I − λA)"
            series={[
              {
                label: 'det(I − λA)',
                color: '#b45309',
                points: report.detCurve.map((d) => ({ x: d.lambda, y: d.det })),
              },
            ]}
            exportName="fredholm-det-curve"
          />
        )}

        {report.linePlot && (
          <ScientificLineChart
            title={L.linePlot}
            xLabel="c"
            yLabel="y"
            series={[
              { label: report.linePlot[0].label, color: '#1e3a8a', points: report.linePlot[0].points },
              {
                label: report.linePlot[1].label,
                color: '#dc2626',
                dashed: true,
                points: report.linePlot[1].points,
              },
            ]}
            exportName="fredholm-lines"
          />
        )}
      </div>
    </div>
  );
}
