import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Download,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { Language, NavSectionId, Translations } from '../core/i18n/translations.ts';
import { computeTrapezoidalIntegral } from '../core/quadrature/index.ts';
import type { ComputationRecord } from '../core/storage/index.ts';
import { MathFormula } from './MathFormula.tsx';

interface DashboardViewProps {
  lang: Language;
  t: Translations;
  records: ComputationRecord[];
  testSummary: { passed: number; total: number } | null;
  onNavigate: (id: NavSectionId) => void;
  onOpenCalculator: () => void;
  onOpenLab: () => void;
  onReopenRecord: (record: ComputationRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearHistory: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onExportLatex: () => void;
  onExportPython: () => void;
  onPrintPdf: () => void;
}

const HERO_PRESETS = [
  { id: 'exp', label: 'eˣ', expr: 'exp(x)', a: '0', b: '1', latex: String.raw`\int_0^1 e^x\,dx`, exact: Math.E - 1 },
  { id: 'atan', label: '1/(1+x²)', expr: '1/(1+x^2)', a: '0', b: '1', latex: String.raw`\int_0^1 \frac{dx}{1+x^2}`, exact: Math.PI / 4 },
  { id: 'sin', label: 'sin(x)', expr: 'sin(x)', a: '0', b: 'pi', latex: String.raw`\int_0^{\pi} \sin(x)\,dx`, exact: 2 },
  { id: 'poly', label: 'x²', expr: 'x^2', a: '0', b: '1', latex: String.raw`\int_0^1 x^2\,dx`, exact: 1 / 3 },
] as const;

const COPY = {
  uz: {
    browseModern: '14+3 usulni ko‘rish',
    miniTitle: 'Jonli tezkor hisob',
    miniPartitions: 'Bo‘limlar N',
    miniExactErr: 'Xato',
    miniOpenFull: 'To‘liq tahlil',
    modulesEyebrow: 'Laboratoriya bo‘limlari',
    modulesTitle: 'Yagona ilmiy ish muhiti',
    modulesSubtitle: 'Kvadraturadan tortib Sobolev fazosi va integral tenglamalargacha barcha bo‘limlar bir platformada.',
    openModule: 'Ochish',
    emptyTitle: 'Hali saqlangan hisoblar yo‘q',
    emptyHint: 'Birinchi integralni hisoblang va tarixda saqlang — barcha eksport formatlari avtomatik ochiladi.',
    startComputing: 'Kalkulyatorni ochish',
    searchPlaceholder: 'Ifoda yoki oraliq bo‘yicha qidirish...',
    all: 'Barchasi',
    verified: 'Tasdiqlangan',
    warning: 'Ogohlantirish',
    noMatches: 'Filtrga mos yozuv topilmadi.',
    sobolevKicker: 'Seminormali fazo',
    sobolevTitle: 'Optimal Sobolev laboratoriyasi',
    sobolevDesc: 'L₂⁽ᵐ⁾(0,1) fazoda optimal og‘irliklar, ||ℓ|| normasi, Peano yadrosi va Riesz ekstremal funksiyasi (m = 1..5).',
    modules: [
      {
        id: 'classical' as NavSectionId,
        code: '01',
        title: 'Klassik kalkulyator',
        desc: 'Istalgan tenglamani qulay sintaksisda kiriting, trapetsiyalar va nazariy/amaliy xatoni alohida ko‘ring.',
        tag: 'C²[a, b] · AST',
      },
      {
        id: 'modern' as NavSectionId,
        code: '02',
        title: 'Zamonaviy kvadraturalar',
        desc: 'Simpson, Romberg, Clenshaw-Curtis, Gauss-Legendre, Kronrod, Tanh-Sinh, Monte-Karlo va Sobol QMC.',
        tag: '14 + 3 Gauss',
      },
      {
        id: 'equations' as NavSectionId,
        code: '04',
        title: 'Integral tenglamalar',
        desc: 'Fredholm II (Nyström, Picard, kollokatsiya, Galyorkin), Volterra II, Fredholm I (Tixonov) va chiziqsiz.',
        tag: 'Fredholm & Volterra',
      },
      {
        id: 'error' as NavSectionId,
        code: '05',
        title: 'Xato va log-log tahlil',
        desc: 'Kuzatilgan yaqinlashish tartibi p, log-log xato grafiklari va vaqt o‘lchovlari.',
        tag: 'O(hᵖ) · PNG / SVG',
      },
      {
        id: 'selection' as NavSectionId,
        code: '06',
        title: 'Avtomatik usul tanlash',
        desc: 'Funksiya xususiyatlariga asoslangan tavsiya va 70/30 holdout nazoratli o‘zini o‘qitish.',
        tag: 'Holdout Verified',
      },
      {
        id: 'computational' as NavSectionId,
        code: '07',
        title: 'Xavfsiz AST & Testlar',
        desc: 'eval() siz xavfsiz parser inspektori, tokenlar, AST daraxti va 46 ta avtomatik test.',
        tag: 'Zero-Eval · 46 Tests',
      },
    ],
  },
  en: {
    browseModern: 'Explore 14+3 Methods',
    miniTitle: 'Live Quick Integral',
    miniPartitions: 'Subintervals N',
    miniExactErr: 'Error',
    miniOpenFull: 'Open full analysis',
    modulesEyebrow: 'Laboratory Modules',
    modulesTitle: 'One unified scientific workspace',
    modulesSubtitle: 'Navigate directly from classical quadrature to Sobolev optimization and integral equation solvers.',
    openModule: 'Open',
    emptyTitle: 'No saved computations yet',
    emptyHint: 'Run your first integral and save it to unlock JSON, CSV, LaTeX, Python, and PDF exports.',
    startComputing: 'Open calculator',
    searchPlaceholder: 'Search by expression or bounds...',
    all: 'All',
    verified: 'Verified',
    warning: 'Warning',
    noMatches: 'No records match the active filter.',
    sobolevKicker: 'Seminormed Space',
    sobolevTitle: 'Optimal Sobolev Laboratory',
    sobolevDesc: 'Optimal weights C_γ, functional norm ||ℓ||, Peano kernel K_m(t), and Riesz extremal function for m = 1..5.',
    modules: [
      {
        id: 'classical' as NavSectionId,
        code: '01',
        title: 'Classical Calculator',
        desc: 'Type any natural math expression and inspect separated theoretical bounds vs empirical error.',
        tag: 'C²[a, b] · AST',
      },
      {
        id: 'modern' as NavSectionId,
        code: '02',
        title: 'Modern Quadratures',
        desc: 'Simpson, Romberg, Clenshaw-Curtis, Gauss-Legendre, Kronrod, Tanh-Sinh, Monte Carlo, and Sobol QMC.',
        tag: '14 + 3 Gauss',
      },
      {
        id: 'equations' as NavSectionId,
        code: '04',
        title: 'Integral Equations',
        desc: 'Fredholm II (Nyström, Picard, collocation, Galerkin), Volterra II, Fredholm I (Tikhonov), and nonlinear.',
        tag: 'Fredholm & Volterra',
      },
      {
        id: 'error' as NavSectionId,
        code: '05',
        title: 'Error & Log-Log Analysis',
        desc: 'Empirical convergence orders p, log-log error curves, and runtime scaling plots.',
        tag: 'O(hᵖ) · PNG / SVG',
      },
      {
        id: 'selection' as NavSectionId,
        code: '06',
        title: 'Auto Method Selection',
        desc: 'Feature-aware quadrature ranking with verified 70/30 holdout self-learning rollback.',
        tag: 'Holdout Verified',
      },
      {
        id: 'computational' as NavSectionId,
        code: '07',
        title: 'Safe AST & Test Suite',
        desc: 'Zero-eval parser inspector showing tokens, AST depth, and live automated verification.',
        tag: 'Zero-Eval · 46 Tests',
      },
    ],
  },
  ru: {
    browseModern: 'Смотреть 14+3 метода',
    miniTitle: 'Живой экспресс-интеграл',
    miniPartitions: 'Разбиения N',
    miniExactErr: 'Ошибка',
    miniOpenFull: 'Полный анализ',
    modulesEyebrow: 'Модули лаборатории',
    modulesTitle: 'Единая научная рабочая среда',
    modulesSubtitle: 'Переходите от классических квадратур к оптимизации Соболева и интегральным уравнениям.',
    openModule: 'Открыть',
    emptyTitle: 'Сохранённых расчётов пока нет',
    emptyHint: 'Вычислите первый интеграл и сохраните его для экспорта в JSON, CSV, LaTeX, Python и PDF.',
    startComputing: 'Открыть калькулятор',
    searchPlaceholder: 'Поиск по выражению или пределам...',
    all: 'Все',
    verified: 'Проверено',
    warning: 'Предупреждение',
    noMatches: 'Нет записей по заданному фильтру.',
    sobolevKicker: 'Полунормированное пространство',
    sobolevTitle: 'Оптимальная лаборатория Соболева',
    sobolevDesc: 'Оптимальные веса C_γ, норма ||ℓ||, ядро Пеано K_m(t) и экстремальная функция Рисса (m = 1..5).',
    modules: [
      {
        id: 'classical' as NavSectionId,
        code: '01',
        title: 'Классический калькулятор',
        desc: 'Свободный ввод выражений, трапеции и раздельное отображение теоретической и практической ошибки.',
        tag: 'C²[a, b] · AST',
      },
      {
        id: 'modern' as NavSectionId,
        code: '02',
        title: 'Современные квадратуры',
        desc: 'Симпсон, Ромберг, Кленшоу-Кёртис, Гаусс-Лежандр, Кронрод, Tanh-Sinh, Монте-Карло и Соболь QMC.',
        tag: '14 + 3 Gauss',
      },
      {
        id: 'equations' as NavSectionId,
        code: '04',
        title: 'Интегральные уравнения',
        desc: 'Фредгольм II (Нистрём, Пикар, коллокация, Галёркин), Вольтерра II, Фредгольм I (Тихонов) и нелинейные.',
        tag: 'Fredholm & Volterra',
      },
      {
        id: 'error' as NavSectionId,
        code: '05',
        title: 'Анализ ошибок и log-log',
        desc: 'Наблюдаемый порядок сходимости p, логарифмические графики ошибок и масштабирование времени.',
        tag: 'O(hᵖ) · PNG / SVG',
      },
      {
        id: 'selection' as NavSectionId,
        code: '06',
        title: 'Автовыбор метода',
        desc: 'Ранжирование квадратур по свойствам функции с holdout-проверкой 70/30.',
        tag: 'Holdout Verified',
      },
      {
        id: 'computational' as NavSectionId,
        code: '07',
        title: 'Безопасный AST и тесты',
        desc: 'Инспектор парсера без eval(), токены, дерево AST и 46 автоматических тестов.',
        tag: 'Zero-Eval · 46 Tests',
      },
    ],
  },
} as const;

function statusText(status: ComputationRecord['verificationStatus'], t: Translations): string {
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

function statusClass(status: ComputationRecord['verificationStatus']): string {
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

function formatMethodLabel(rec: ComputationRecord): string {
  const code = String(rec.methodCode);
  if (code === 'composite_trapezoidal') {
    return `Trapezoidal (N=${rec.parameters.n})`;
  }
  return `${code.replace(/_/g, ' ')} (N=${rec.parameters.n})`;
}

/** Crisp miniature geometric math glyphs for module showcase tiles */
function ModuleMiniGlyph({ id }: { id: NavSectionId }) {
  const stroke = 'currentColor';
  if (id === 'classical') {
    return (
      <svg viewBox="0 0 80 32" className="w-16 h-7 text-blue-700 dark:text-sky-400" fill="none" aria-hidden="true">
        <path d="M8 26 L8 21 L24 17 L40 12 L56 8 L72 6 L72 26 Z" fill="currentColor" fillOpacity="0.14" />
        <path d="M24 17 V26 M40 12 V26 M56 8 V26" stroke={stroke} strokeOpacity="0.35" strokeWidth="1" />
        <path d="M8 21 C26 17, 44 9, 72 6" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M6 26 H74" stroke={stroke} strokeOpacity="0.3" strokeWidth="1" />
      </svg>
    );
  }
  if (id === 'modern') {
    return (
      <svg viewBox="0 0 80 32" className="w-16 h-7 text-indigo-700 dark:text-sky-300" fill="none" aria-hidden="true">
        <path d="M6 26 H74" stroke={stroke} strokeOpacity="0.3" strokeWidth="1" />
        <path d="M8 22 C24 6, 42 26, 72 8" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        {[14, 26, 40, 54, 66].map((cx, i) => (
          <circle key={cx} cx={cx} cy={[15.5, 13, 17, 15.5, 11][i]} r="2.6" fill="currentColor" />
        ))}
      </svg>
    );
  }
  if (id === 'equations') {
    return (
      <svg viewBox="0 0 80 32" className="w-16 h-7 text-sky-700 dark:text-sky-400" fill="none" aria-hidden="true">
        <path d="M8 26 L72 8" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
        <path d="M8 10 L72 22" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
        <circle cx="44" cy="16" r="3" fill="#0ea5e9" />
      </svg>
    );
  }
  if (id === 'error') {
    return (
      <svg viewBox="0 0 80 32" className="w-16 h-7 text-emerald-700 dark:text-emerald-400" fill="none" aria-hidden="true">
        <path d="M8 6 V26 H74" stroke={stroke} strokeOpacity="0.3" strokeWidth="1" />
        <path d="M12 8 L28 14 L46 20 L68 24" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M12 10 L28 18 L46 23 L68 25" stroke="#0284c7" strokeWidth="1.3" strokeDasharray="3 2" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'selection') {
    return (
      <svg viewBox="0 0 80 32" className="w-16 h-7 text-blue-800 dark:text-sky-300" fill="none" aria-hidden="true">
        <rect x="8" y="6" width="16" height="5" rx="2" fill="currentColor" fillOpacity="0.9" />
        <rect x="8" y="14" width="44" height="5" rx="2" fill="currentColor" fillOpacity="0.45" />
        <rect x="8" y="22" width="60" height="5" rx="2" fill="currentColor" fillOpacity="0.22" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 32" className="w-16 h-7 text-slate-700 dark:text-slate-300" fill="none" aria-hidden="true">
      <circle cx="40" cy="7" r="3" fill="currentColor" />
      <circle cx="22" cy="23" r="3" fill="currentColor" fillOpacity="0.7" />
      <circle cx="58" cy="23" r="3" fill="currentColor" fillOpacity="0.7" />
      <path d="M38 9 L24 21 M42 9 L56 21" stroke={stroke} strokeOpacity="0.6" strokeWidth="1.5" />
    </svg>
  );
}

export function DashboardView({
  lang,
  t,
  records,
  testSummary,
  onNavigate,
  onOpenCalculator,
  onOpenLab,
  onReopenRecord,
  onDeleteRecord,
  onClearHistory,
  onExportJson,
  onExportCsv,
  onExportLatex,
  onExportPython,
  onPrintPdf,
}: DashboardViewProps) {
  const C = COPY[lang];
  const [heroPresetId, setHeroPresetId] = useState<(typeof HERO_PRESETS)[number]['id']>('exp');
  const [heroN, setHeroN] = useState(10);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [sobolevImgFailed, setSobolevImgFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'warning'>('all');

  const activeHeroPreset =
    HERO_PRESETS.find((p) => p.id === heroPresetId) ?? HERO_PRESETS[0];

  const heroComputed = useMemo(
    () =>
      computeTrapezoidalIntegral({
        expression: activeHeroPreset.expr,
        lowerBoundRaw: activeHeroPreset.a,
        upperBoundRaw: activeHeroPreset.b,
        n: heroN,
        exactValue: activeHeroPreset.exact,
        exactLabel: activeHeroPreset.label,
      }),
    [activeHeroPreset, heroN],
  );

  const miniChart = useMemo(() => {
    if (!heroComputed.ok || heroComputed.samplePoints.length < 2) return null;
    const pts = heroComputed.samplePoints;
    const nodes = heroComputed.trapezoidNodes;
    const W = 320;
    const H = 124;
    const padX = 10;
    const padY = 12;
    const minX = heroComputed.lowerBound;
    const maxX = heroComputed.upperBound;
    const ys = pts.map((p) => p.y).concat([0]);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(1e-9, maxX - minX);
    const spanY = Math.max(1e-9, maxY - minY);
    const sx = (x: number) => padX + ((x - minX) / spanX) * (W - padX * 2);
    const sy = (y: number) => H - padY - ((y - minY) / spanY) * (H - padY * 2);
    const baseY = sy(0);
    const curveD = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`)
      .join(' ');
    const slices = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const n0 = nodes[i];
      const n1 = nodes[i + 1];
      slices.push(
        `M${sx(n0.x).toFixed(1)},${baseY.toFixed(1)} L${sx(n0.x).toFixed(1)},${sy(n0.y).toFixed(1)} L${sx(n1.x).toFixed(1)},${sy(n1.y).toFixed(1)} L${sx(n1.x).toFixed(1)},${baseY.toFixed(1)} Z`,
      );
    }
    return { W, H, baseY, curveD, slices };
  }, [heroComputed]);

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((rec) => {
      if (statusFilter !== 'all' && rec.verificationStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        rec.expressionRaw.toLowerCase().includes(q) ||
        rec.lowerBoundRaw.toLowerCase().includes(q) ||
        rec.upperBoundRaw.toLowerCase().includes(q) ||
        rec.methodCode.toLowerCase().includes(q)
      );
    });
  }, [records, query, statusFilter]);

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* 1. Flagship Scientific Hero Section */}
      <section className="relative overflow-hidden rounded-2xl bg-[#081428] border border-slate-800/80 shadow-[0_24px_60px_-28px_rgba(8,20,40,0.65)] print-break-inside-avoid">
        {/* Background artwork + blueprint grid + calibrated scrim */}
        {!heroImgFailed && (
          <img
            src="/src/assets/images/hero_quadrature_art_1797958868362.jpg"
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55 mix-blend-lighten pointer-events-none select-none"
          />
        )}
        <div
          className="absolute inset-0 hero-grid-overlay opacity-70 pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#071226]/95 via-[#091833]/82 to-[#0b2349]/72 pointer-events-none"
          aria-hidden="true"
        />

        {/* Hero 2-column content */}
        <div className="relative z-10 p-6 sm:p-9 lg:p-11 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left editorial headline */}
          <div className="lg:col-span-7 space-y-5">
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-sky-300/90">
              C²[a, b] · L₂⁽ᵐ⁾(0, 1) · Fredholm &amp; Volterra
            </p>
            <h1 className="text-[clamp(1.85rem,3.4vw,2.85rem)] font-semibold tracking-tight leading-[1.12] text-white [text-wrap:balance]">
              {t.dashboard.heading}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              {t.dashboard.subtitle}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3 print:hidden">
              <button
                type="button"
                onClick={onOpenCalculator}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-[#081428] bg-white hover:bg-sky-50 rounded-lg shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.dashboard.openCalculator}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('modern')}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-100 bg-white/10 hover:bg-white/18 border border-white/20 rounded-lg backdrop-blur-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                {C.browseModern}
              </button>
            </div>
          </div>

          {/* Right Live Interactive Mini-Lab */}
          <div className="lg:col-span-5 rounded-xl bg-[#0b1b36]/85 backdrop-blur-md border border-sky-200/15 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase tracking-[0.1em] text-sky-300">
                {C.miniTitle}
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-950/60 border border-white/10">
                {HERO_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setHeroPresetId(p.id)}
                    className={`px-2 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      heroPresetId === p.id
                        ? 'bg-sky-400/25 text-white ring-1 ring-sky-300/40'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Curve + Trapezoid Slices */}
            <div className="rounded-lg bg-slate-950/55 border border-white/10 p-3">
              {miniChart && (
                <svg
                  viewBox={`0 0 ${miniChart.W} ${miniChart.H}`}
                  className="w-full h-28 overflow-visible"
                  role="img"
                  aria-label={activeHeroPreset.expr}
                >
                  <line
                    x1="8"
                    x2={miniChart.W - 8}
                    y1={miniChart.baseY}
                    y2={miniChart.baseY}
                    stroke="rgba(148,163,184,0.35)"
                    strokeWidth="1"
                  />
                  {miniChart.slices.map((d, i) => (
                    <path
                      key={i}
                      d={d}
                      fill="rgba(56,189,248,0.18)"
                      stroke="rgba(125,211,252,0.55)"
                      strokeWidth="0.9"
                    />
                  ))}
                  <path
                    d={miniChart.curveD}
                    fill="none"
                    stroke="#e0f2fe"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />
                </svg>
              )}

              <div className="mt-2 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-white">
                <div className="text-xs text-sky-200/95">
                  <MathFormula latex={activeHeroPreset.latex} />
                </div>
                {heroComputed.ok && (
                  <div className="text-right">
                    <div className="font-mono text-lg font-semibold tabular-nums text-white leading-none">
                      {heroComputed.resultValue.toFixed(6)}
                    </div>
                    <div className="mt-1 font-mono text-[10px] tabular-nums text-sky-300/85">
                      {C.miniExactErr}:{' '}
                      {heroComputed.empiricalError !== null
                        ? heroComputed.empiricalError.toExponential(2)
                        : '—'}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive N Slider */}
            <div className="flex items-center justify-between gap-4">
              <label className="text-xs font-mono text-slate-300 whitespace-nowrap shrink-0">
                {C.miniPartitions} = <span className="text-white font-semibold tabular-nums">{heroN}</span>
              </label>
              <input
                type="range"
                min={2}
                max={32}
                step={2}
                value={heroN}
                onChange={(e) => setHeroN(Number(e.target.value))}
                className="flex-1 accent-sky-400 cursor-pointer"
              />
              <button
                type="button"
                onClick={onOpenCalculator}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                {C.miniOpenFull}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Unified Hairline-Divided Metrics Bar (strictly real counts) */}
      <section className="lab-card rounded-xl overflow-hidden print-break-inside-avoid">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80">
          <div className="p-5 sm:p-6">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.dashboard.methodsCountLabel}
            </div>
            <div className="mt-1.5 text-3xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50">
              21
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.dashboard.methodsCountNote}
            </div>
          </div>

          <div className="p-5 sm:p-6 border-l border-slate-200/80 dark:border-slate-800/80 lg:border-l-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.dashboard.computationsLabel}
            </div>
            <div className="mt-1.5 text-3xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50">
              {records.length}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.dashboard.computationsNote}
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.dashboard.spacesLabel}
            </div>
            <div className="mt-1.5 text-2xl sm:text-3xl font-mono font-semibold text-slate-900 dark:text-slate-50">
              L₂⁽ᵐ⁾
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.dashboard.spacesNote}
            </div>
          </div>

          <div className="p-5 sm:p-6 border-l border-slate-200/80 dark:border-slate-800/80 lg:border-l-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.dashboard.testsLabel}
            </div>
            <div className="mt-1.5 text-3xl font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {testSummary ? `${testSummary.passed}/${testSummary.total}` : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.dashboard.testsNote}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Interactive Lab Modules Bento Showcase */}
      <section className="space-y-5 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-blue-800 dark:text-sky-400">
              {C.modulesEyebrow}
            </p>
            <h2 className="mt-1 text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              {C.modulesTitle}
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md">
            {C.modulesSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {/* Featured Sobolev Artwork Tile (spans 2 columns on xl when first) */}
          <button
            type="button"
            onClick={() => onNavigate('sobolev')}
            className="module-tile md:col-span-2 group relative overflow-hidden rounded-xl min-h-[208px] text-left bg-[#0c1a33] border border-slate-800/80 shadow-sm cursor-pointer"
          >
            {!sobolevImgFailed && (
              <img
                src="/src/assets/images/sobolev_wave_art_1797958868317.jpg"
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setSobolevImgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-70 transition-transform duration-500 group-hover:scale-[1.03] pointer-events-none select-none"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#071226]/95 via-[#091833]/80 to-[#091833]/35 pointer-events-none" />
            <div className="relative z-10 h-full p-6 sm:p-7 flex flex-col justify-between gap-4">
              <div className="space-y-2 max-w-lg">
                <p className="text-[11px] font-mono uppercase tracking-[0.12em] text-sky-300">
                  03 · {C.sobolevKicker}
                </p>
                <h3 className="text-xl font-semibold text-white tracking-tight">
                  {C.sobolevTitle}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {C.sobolevDesc}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-sky-200/95 bg-slate-950/50 backdrop-blur-sm border border-white/10 rounded-lg px-3 py-1.5">
                  <MathFormula latex={String.raw`\|\ell\|_{L_2^{(m)*}} = \|K_m\|_2`} />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-white group-hover:text-sky-200 transition-colors">
                  {C.openModule}
                  <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </div>
            </div>
          </button>

          {/* Module Tiles */}
          {C.modules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => onNavigate(mod.id)}
              className="module-tile lab-card group rounded-xl p-5 sm:p-6 text-left flex flex-col justify-between gap-5 hover:border-blue-700/40 dark:hover:border-sky-400/40 cursor-pointer"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[11px] font-mono uppercase tracking-[0.1em] text-slate-400 dark:text-slate-500">
                    {mod.code} · {mod.tag}
                  </span>
                  <ModuleMiniGlyph id={mod.id} />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 group-hover:text-blue-900 dark:group-hover:text-sky-300 transition-colors">
                    {mod.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {mod.desc}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs font-medium text-blue-900 dark:text-sky-400">
                <span>{C.openModule}</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 4. Computation History Table */}
      <section className="lab-card rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200/80 dark:border-slate-800/80">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.dashboard.recentTitle}
          </h2>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {[
              { label: 'JSON', fn: onExportJson, req: true },
              { label: 'CSV', fn: onExportCsv, req: true },
              { label: 'LaTeX', fn: onExportLatex, req: true },
              { label: 'Python', fn: onExportPython, req: true },
              { label: 'PDF', fn: onPrintPdf, req: false },
            ].map((btn) => (
              <button
                key={btn.label}
                type="button"
                disabled={btn.req && records.length === 0}
                onClick={btn.fn}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-medium text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> {btn.label}
              </button>
            ))}
            {records.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.dashboard.clearHistory}
              </button>
            )}
          </div>
        </div>

        {/* History Search & Status Filter */}
        {records.length > 0 && (
          <div className="px-6 py-3 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={C.searchPlaceholder}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800 dark:focus:ring-sky-500"
              />
            </div>

            <div className="inline-flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs">
              {(['all', 'verified', 'warning'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {C[st]}
                </button>
              ))}
            </div>
          </div>
        )}

        {records.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <div className="w-11 h-11 mx-auto rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center text-slate-500 dark:text-slate-400">
              <Calculator className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {C.emptyTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {C.emptyHint}
              </p>
            </div>
            <div className="pt-1 flex items-center justify-center gap-3 print:hidden">
              <button
                type="button"
                onClick={onOpenCalculator}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b1930] hover:bg-blue-900 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer"
              >
                {C.startComputing}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onOpenLab}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                {t.dashboard.openParserLab}
              </button>
            </div>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {C.noMatches}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
                  <th className="py-3 px-4 whitespace-nowrap">{t.dashboard.colExpression}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t.dashboard.colBounds}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t.dashboard.colMethod}</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">{t.dashboard.colResult}</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">{t.dashboard.colError}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t.dashboard.colStatus}</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right print:hidden">{t.dashboard.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {filteredRecords.map((rec) => (
                  <tr
                    key={rec.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {rec.expressionRaw}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      [{rec.lowerBoundRaw}, {rec.upperBoundRaw}]
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatMethodLabel(rec)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-right text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {rec.resultValue.toFixed(8)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-right text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {rec.empiricalError !== null ? rec.empiricalError.toExponential(2) : '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${statusClass(rec.verificationStatus)}`}
                    >
                      {statusText(rec.verificationStatus, t)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap print:hidden">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onReopenRecord(rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-900 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {t.dashboard.reopen}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(rec.id)}
                          aria-label={t.dashboard.deleteRecord}
                          className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
