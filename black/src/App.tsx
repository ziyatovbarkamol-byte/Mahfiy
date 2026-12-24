import { useEffect, useMemo, useState, type ComponentType } from 'react';
import {
  Activity,
  BookOpen,
  Calculator,
  Compass,
  FileText,
  FlaskConical,
  Home,
  Layers,
  Library,
  Menu,
  Moon,
  Sigma,
  Sun,
  Target,
  Terminal,
  TrendingDown,
  Waves,
  X,
} from 'lucide-react';
import {
  TRANSLATIONS,
  type Language,
  type NavSectionId,
} from './core/i18n/translations.ts';
import type { IntegralSuccess } from './core/quadrature/index.ts';
import {
  createLocalComputationRepository,
  createRecordFromResult,
  serializeRecordsToCsv,
  serializeRecordsToJson,
  type ComputationRecord,
} from './core/storage/index.ts';
import {
  exportHistoryToLatex,
  exportHistoryToPython,
} from './core/reports/exportReports.ts';
import { runStage1TestSuite, type TestSuiteReport } from './core/tests/stage1Suite.ts';
import { DashboardView } from './components/DashboardView.tsx';
import {
  ClassicalCalculatorView,
  type CalculatorDraft,
} from './components/ClassicalCalculatorView.tsx';
import { ModernMethodsView } from './components/ModernMethodsView.tsx';
import { SobolevLabView } from './components/SobolevLabView.tsx';
import { IntegralEquationsView } from './components/IntegralEquationsView.tsx';
import { AnalysisView } from './components/AnalysisView.tsx';
import { TheoryAndRefsView } from './components/TheoryAndRefsView.tsx';
import { ComputationalLabView } from './components/ComputationalLabView.tsx';
import { DocumentationView } from './components/DocumentationView.tsx';

interface NavEntry {
  id: NavSectionId;
  icon: ComponentType<{ className?: string }>;
}

const CORE_NAV: NavEntry[] = [
  { id: 'home', icon: Home },
  { id: 'classical', icon: Calculator },
  { id: 'modern', icon: Layers },
  { id: 'optimal', icon: Target },
  { id: 'sobolev', icon: Waves },
  { id: 'equations', icon: Sigma },
  { id: 'theory', icon: BookOpen },
];

const LAB_NAV: NavEntry[] = [
  { id: 'selection', icon: Compass },
  { id: 'error', icon: TrendingDown },
  { id: 'visualization', icon: Activity },
  { id: 'experiments', icon: FlaskConical },
  { id: 'computational', icon: Terminal },
  { id: 'references', icon: Library },
  { id: 'documentation', icon: FileText },
];

const GROUP_LABELS: Record<Language, { core: string; lab: string }> = {
  uz: { core: 'Asosiy modullar', lab: 'Tahlil va laboratoriya' },
  en: { core: 'Core Modules', lab: 'Analysis & Lab' },
  ru: { core: 'Основные модули', lab: 'Анализ и лаборатория' },
};

const DEFAULT_DRAFT: CalculatorDraft = {
  expression: 'exp(x)',
  lowerBoundRaw: '0',
  upperBoundRaw: '1',
  n: 32,
  exactValue: Math.E - 1,
  exactLabel: 'e - 1',
};

function BrandMark() {
  return (
    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#0b1930] to-[#1d4ed8] dark:from-[#1e3a8a] dark:to-[#0284c7] flex items-center justify-center shrink-0 shadow-sm ring-1 ring-white/15">
      <svg
        viewBox="0 0 28 28"
        fill="none"
        className="w-5 h-5"
        aria-hidden="true"
      >
        <path
          d="M17.5 6.5C15.9 6.5 15.1 7.6 14.8 9.8L13.2 18.2C12.9 20.4 12.1 21.5 10.5 21.5"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M6 19.5C9.5 19.5 10.8 11.5 14 11.5C17.2 11.5 18.5 17 22 17"
          stroke="#7DD3FC"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeOpacity="0.9"
        />
      </svg>
    </div>
  );
}

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function App() {
  const repository = useMemo(() => createLocalComputationRepository(), []);

  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = window.localStorage.getItem('oql_lang');
      if (saved === 'uz' || saved === 'en' || saved === 'ru') return saved;
    } catch {
      // ignore storage errors
    }
    return 'uz';
  });

  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('oql_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // ignore storage errors
    }
    return false;
  });

  const [activeNav, setActiveNav] = useState<NavSectionId>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [records, setRecords] = useState<ComputationRecord[]>(() => repository.list());
  const [draft, setDraft] = useState<CalculatorDraft>(DEFAULT_DRAFT);
  const [testReport, setTestReport] = useState<TestSuiteReport | null>(() => runStage1TestSuite());

  const t = TRANSLATIONS[lang];
  const groups = GROUP_LABELS[lang];

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('oql_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem('oql_lang', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const navigate = (id: NavSectionId) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveResult = (result: IntegralSuccess) => {
    const record = createRecordFromResult(result);
    const updated = repository.save(record);
    setRecords(updated);
  };

  const handleReopenRecord = (record: ComputationRecord) => {
    setDraft({
      expression: record.expressionRaw,
      lowerBoundRaw: record.lowerBoundRaw,
      upperBoundRaw: record.upperBoundRaw,
      n: record.parameters.n,
      exactValue: record.exactValue,
      exactLabel: record.exactLabel,
    });
    navigate('classical');
  };

  const handleDeleteRecord = (id: string) => {
    setRecords(repository.remove(id));
  };

  const handleClearHistory = () => {
    setRecords(repository.clear());
  };

  const handleExportJson = () => {
    triggerDownload(
      serializeRecordsToJson(records),
      'optimal-quadrature-history.json',
      'application/json',
    );
  };

  const handleExportCsv = () => {
    triggerDownload(
      serializeRecordsToCsv(records),
      'optimal-quadrature-history.csv',
      'text/csv;charset=utf-8',
    );
  };

  const handleExportLatex = () => {
    triggerDownload(
      exportHistoryToLatex(records),
      'optimal-quadrature-report.tex',
      'application/x-tex;charset=utf-8',
    );
  };

  const handleExportPython = () => {
    triggerDownload(
      exportHistoryToPython(records),
      'optimal_quadrature_repro.py',
      'text/x-python;charset=utf-8',
    );
  };

  const handleRunTests = () => {
    setTestReport(runStage1TestSuite());
  };

  const renderNavItem = (item: NavEntry) => {
    const Icon = item.icon;
    const selected = activeNav === item.id;
    return (
      <li key={item.id}>
        <button
          type="button"
          onClick={() => navigate(item.id)}
          className={`group w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-lg text-[13.5px] transition-all duration-150 whitespace-nowrap cursor-pointer ${
            selected
              ? 'bg-[#0b1930] text-white font-medium shadow-xs dark:bg-sky-500/18 dark:text-sky-200 dark:ring-1 dark:ring-sky-400/30'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/90 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Icon
            className={`w-4 h-4 shrink-0 transition-colors ${
              selected
                ? 'text-sky-300 dark:text-sky-300'
                : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-700 dark:group-hover:text-slate-300'
            }`}
          />
          <span className="truncate">{t.nav[item.id]}</span>
        </button>
      </li>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white/95 dark:bg-[#09101d] border-r border-slate-200/80 dark:border-slate-800/90">
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer group"
        >
          <BrandMark />
          <div className="min-w-0 leading-tight">
            <div className="text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-50 truncate">
              Quadrature Lab
            </div>
            <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400 truncate">
              L₂⁽ᵐ⁾ · Scientific
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={t.closeMenu}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div>
          <p className="px-3 mb-2 text-[10px] font-mono font-medium uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
            {groups.core}
          </p>
          <ul className="space-y-1">{CORE_NAV.map(renderNavItem)}</ul>
        </div>

        <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800/70">
          <p className="px-3 mb-2 text-[10px] font-mono font-medium uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
            {groups.lab}
          </p>
          <ul className="space-y-1">{LAB_NAV.map(renderNavItem)}</ul>
        </div>
      </nav>
    </div>
  );

  return (
    <div className="min-h-screen flex math-grid-canvas text-slate-900 dark:text-slate-100">
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 sticky top-0 h-screen print:hidden">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean 1-row Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/85 dark:bg-[#09101d]/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t.openMenu}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="hidden sm:inline text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.appName}
              </button>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {t.nav[activeNav]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Language segmented control */}
            <div
              role="group"
              aria-label="Language"
              className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800/90 rounded-lg border border-slate-200/70 dark:border-slate-700/70"
            >
              {(['uz', 'en', 'ru'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2.5 py-1 text-[11px] font-mono font-semibold uppercase rounded-md transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    lang === code
                      ? 'bg-white dark:bg-slate-950 text-[#0b1930] dark:text-sky-300 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            {/* Light / Dark Toggle */}
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label={dark ? t.themeLight : t.themeDark}
              title={dark ? t.themeLight : t.themeDark}
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-slate-300 dark:hover:text-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {activeNav === 'home' && (
            <DashboardView
              lang={lang}
              t={t}
              records={records}
              testSummary={
                testReport ? { passed: testReport.passed, total: testReport.total } : null
              }
              onNavigate={navigate}
              onOpenCalculator={() => navigate('classical')}
              onOpenLab={() => navigate('computational')}
              onReopenRecord={handleReopenRecord}
              onDeleteRecord={handleDeleteRecord}
              onClearHistory={handleClearHistory}
              onExportJson={handleExportJson}
              onExportCsv={handleExportCsv}
              onExportLatex={handleExportLatex}
              onExportPython={handleExportPython}
              onPrintPdf={() => window.print()}
            />
          )}

          {activeNav === 'theory' && <TheoryAndRefsView lang={lang} mode="theory" />}
          {activeNav === 'references' && <TheoryAndRefsView lang={lang} mode="references" />}

          {activeNav === 'classical' && (
            <ClassicalCalculatorView
              t={t}
              draft={draft}
              onDraftChange={setDraft}
              onSaveResult={handleSaveResult}
            />
          )}

          {activeNav === 'modern' && <ModernMethodsView lang={lang} />}

          {(activeNav === 'optimal' || activeNav === 'sobolev') && (
            <SobolevLabView lang={lang} />
          )}

          {activeNav === 'equations' && <IntegralEquationsView lang={lang} />}

          {(activeNav === 'selection' ||
            activeNav === 'error' ||
            activeNav === 'visualization' ||
            activeNav === 'experiments') && (
            <AnalysisView lang={lang} mode={activeNav} records={records} />
          )}

          {activeNav === 'computational' && (
            <ComputationalLabView
              t={t}
              testReport={testReport}
              onRunTests={handleRunTests}
            />
          )}

          {activeNav === 'documentation' && <DocumentationView t={t} />}
        </main>

        <footer className="border-t border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-[#09101d]/60 px-4 sm:px-6 lg:px-8 py-4 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">{t.appName}</span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span>{t.stageTag}</span>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            KaTeX · Zero-Eval AST · L₂⁽ᵐ⁾(0, 1)
          </span>
        </footer>
      </div>
    </div>
  );
}
