import type { Translations } from '../core/i18n/translations.ts';
import { PageHeader } from './PageHeader.tsx';

interface DocumentationViewProps {
  t: Translations;
}

const SCHEMA_SNIPPET = `CREATE TABLE IF NOT EXISTS computation_runs (
  id                  UUID PRIMARY KEY,
  problem_type        VARCHAR(64) NOT NULL,
  expression_raw      VARCHAR(256) NOT NULL,
  expression_latex    TEXT NOT NULL,
  ast_node_count      INTEGER NOT NULL CHECK (ast_node_count BETWEEN 1 AND 128),
  lower_bound         DOUBLE PRECISION NOT NULL,
  upper_bound         DOUBLE PRECISION NOT NULL,
  method_code         VARCHAR(64) NOT NULL,
  method_parameters   JSONB NOT NULL,
  result_value        DOUBLE PRECISION NOT NULL,
  theoretical_bound   DOUBLE PRECISION,
  reference_method    VARCHAR(64) NOT NULL,
  reference_value     DOUBLE PRECISION,
  empirical_error     DOUBLE PRECISION,
  verification_status VARCHAR(32) NOT NULL,
  elapsed_ms          DOUBLE PRECISION NOT NULL,
  app_version         VARCHAR(32) NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);`;

const RUN_COMMANDS = `# Install dependencies
npm install

# Run full verification test suite (Stages 1-8 CLI)
npx tsx src/core/tests/runTests.ts

# Type-check & production build
npm run lint
npm run build`;

export function DocumentationView({ t }: DocumentationViewProps) {
  const stageNums = [1, 2, 3, 4, 5, 6, 7, 8];

  return (
    <div className="space-y-8 max-w-5xl">
      <PageHeader
        kicker={`${t.stageTag} · Architecture & Blueprint`}
        title={t.docs.heading}
        subtitle={t.docs.subtitle}
      />

      {/* Architecture & Stack Note */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="lab-card rounded-xl p-6 space-y-2.5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.docs.archTitle}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.docs.archBody}
          </p>
        </section>

        <section className="lab-card rounded-xl p-6 space-y-2.5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.docs.stackTitle}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.docs.stackNote}
          </p>
        </section>
      </div>

      {/* Security Safeguards & Limitations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="lab-card rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.docs.securityTitle}
          </h2>
          <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed list-disc pl-5">
            {t.docs.securityPoints.map((pt, i) => (
              <li key={i}>{pt}</li>
            ))}
          </ul>
        </section>

        <section className="lab-card rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.docs.limitationsTitle}
          </h2>
          <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed list-disc pl-5">
            {t.docs.limitations.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
        </section>
      </div>

      {/* Run Commands */}
      <section className="lab-card rounded-xl p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {t.docs.runCmdTitle}
        </h2>
        <pre className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md p-4 font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto">
          {RUN_COMMANDS}
        </pre>
      </section>

      {/* PostgreSQL Schema Blueprint */}
      <section className="lab-card rounded-xl p-6 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.docs.dbTitle}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.docs.dbNote}
          </p>
        </div>
        <pre className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md p-4 font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto">
          {SCHEMA_SNIPPET}
        </pre>
      </section>

      {/* 8-Stage Roadmap Table */}
      <section className="lab-card rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.docs.roadmapTitle}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
                <th className="py-3 px-4 whitespace-nowrap">{t.docs.colStage}</th>
                <th className="py-3 px-4">{t.docs.colScope}</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">{t.docs.colState}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {stageNums.map((num) => (
                <tr key={num}>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {t.stages[num].title}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {t.stages[num].scope}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-right whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                    ✓ {t.docs.stateDone}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
