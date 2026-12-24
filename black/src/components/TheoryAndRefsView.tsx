import type { Language } from '../core/i18n/translations.ts';
import { MathFormula } from './MathFormula.tsx';
import { PageHeader } from './PageHeader.tsx';

interface TheoryAndRefsViewProps {
  lang: Language;
  mode: 'theory' | 'references';
}

const CLASSIC_REFERENCES = [
  {
    authors: 'Davis, P. J., & Rabinowitz, P.',
    title: 'Methods of Numerical Integration (2nd ed.)',
    venue: 'Academic Press, 1984',
  },
  {
    authors: 'Sobolev, S. L., & Vaskevich, V. L.',
    title: 'The Theory of Cubature Formulas',
    venue: 'Springer / Kluwer Academic Publishers, 1997',
  },
  {
    authors: 'Takahasi, H., & Mori, M.',
    title: 'Double Exponential Formulas for Numerical Integration',
    venue: 'Publications of the RIMS, Kyoto University, 1974',
  },
  {
    authors: 'Atkinson, K. E.',
    title: 'The Numerical Solution of Integral Equations of the Second Kind',
    venue: 'Cambridge University Press, 1997',
  },
  {
    authors: 'Tikhonov, A. N., & Arsenin, V. Y.',
    title: 'Solutions of Ill-Posed Problems',
    venue: 'Winston & Sons, 1977',
  },
  {
    authors: 'Trefethen, L. N.',
    title: 'Is Gauss Quadrature Better than Clenshaw-Curtis?',
    venue: 'SIAM Review, 2008',
  },
];

const TEXT = {
  uz: {
    refsTitle: 'Adabiyotlar',
    refsSubtitle: 'Qat’iy qoida: tekshirilmagan DOI yoki soxta manbalar qo‘shilmaydi.',
    doiOmitted: 'DOI ko‘rsatilmagan (oflayn tekshirilmagan)',
    theoryTitle: 'Matematik nazariya',
    sec1: '1. Klassik kvadratura va xato bahosi',
    sec2: '2. Seminormali Sobolev fazosi L₂⁽ᵐ⁾(0, 1)',
    sec2Body:
      'Seminormali L₂⁽ᵐ⁾(0,1) fazosi to‘liq normali W₂ᵐ fazosidan farq qiladi: unda m−1 darajagacha ko‘phadlar seminormasi nolga teng.',
    sec3: '3. Integral tenglamalar (Fredholm va Volterra)',
  },
  en: {
    refsTitle: 'References',
    refsSubtitle: 'Strict rule: unverified DOIs and fabricated citations are never included.',
    doiOmitted: 'DOI omitted (not verified offline)',
    theoryTitle: 'Mathematical Theory',
    sec1: '1. Classical Quadrature & Error Bounds',
    sec2: '2. Sobolev Seminorm Space L₂⁽ᵐ⁾(0, 1)',
    sec2Body:
      'The seminormed space L₂⁽ᵐ⁾(0,1) differs from the full-norm space W₂ᵐ: polynomials of degree ≤ m−1 lie in the kernel of the seminorm.',
    sec3: '3. Integral Equations (Fredholm & Volterra)',
  },
  ru: {
    refsTitle: 'Литература',
    refsSubtitle: 'Строгое правило: неподтверждённые DOI и вымышленные источники не приводятся.',
    doiOmitted: 'DOI опущен (не проверен офлайн)',
    theoryTitle: 'Математическая теория',
    sec1: '1. Классические квадратуры и оценки погрешности',
    sec2: '2. Полунормированное пространство Соболева L₂⁽ᵐ⁾(0, 1)',
    sec2Body:
      'Полунормированное пространство L₂⁽ᵐ⁾(0,1) отличается от полного W₂ᵐ: полиномы степени ≤ m−1 имеют нулевую полунорму.',
    sec3: '3. Интегральные уравнения (Фредгольм и Вольтерра)',
  },
} as const;

export function TheoryAndRefsView({ lang, mode }: TheoryAndRefsViewProps) {
  const L = TEXT[lang];

  if (mode === 'references') {
    return (
      <div className="space-y-6 max-w-4xl">
        <PageHeader
          kicker="Verified Literature"
          title={L.refsTitle}
          subtitle={L.refsSubtitle}
        />

        <div className="lab-card rounded-xl divide-y divide-slate-200/80 dark:divide-slate-800/80">
          {CLASSIC_REFERENCES.map((ref, idx) => (
            <div key={idx} className="p-5 space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {idx + 1}. {ref.title}
              </div>
              <div className="text-xs text-slate-700 dark:text-slate-300">
                {ref.authors} — {ref.venue}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {L.doiOmitted}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        kicker="Theory · Foundations"
        title={L.theoryTitle}
        formula={String.raw`\|\ell\|^2 = (-1)^m \left[\sum C_\beta C_\gamma G - 2\sum C_\beta F + \frac{1}{(2m+1)!}\right]`}
      />

      <section className="lab-card rounded-xl p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{L.sec1}</h2>
        <div className="text-slate-900 dark:text-slate-100 overflow-x-auto">
          <MathFormula
            latex={String.raw`I(f) = \int_a^b f(x)\,dx \approx \sum_{\beta=0}^N C_\beta f(x_\beta), \qquad |R_N^{\text{Trap}}| \le \frac{(b-a)^3}{12 N^2} \max_{x \in [a,b]} |f''(x)|`}
            displayMode
          />
        </div>
      </section>

      <section className="lab-card rounded-xl p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{L.sec2}</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{L.sec2Body}</p>
        <div className="text-slate-900 dark:text-slate-100 overflow-x-auto space-y-2">
          <MathFormula
            latex={String.raw`G(x) = \frac{|x|^{2m-1}}{2(2m-1)!}, \qquad F(x) = \frac{x^{2m} + (1-x)^{2m}}{2(2m)!}`}
            displayMode
          />
          <MathFormula
            latex={String.raw`\sum_{\gamma=0}^N C_\gamma G(x_\beta - x_\gamma) + P_{m-1}(x_\beta) = F(x_\beta), \qquad \sum_{\gamma=0}^N C_\gamma x_\gamma^\alpha = \frac{1}{\alpha+1}\ (\alpha=0,\dots,m-1)`}
            displayMode
          />
          <MathFormula
            latex={String.raw`\|\ell\|^2 = (-1)^m \left[\sum_{\beta,\gamma} C_\beta C_\gamma G(x_\beta - x_\gamma) - 2\sum_\beta C_\beta F(x_\beta) + \frac{1}{(2m+1)!}\right]`}
            displayMode
          />
        </div>
      </section>

      <section className="lab-card rounded-xl p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{L.sec3}</h2>
        <div className="text-slate-900 dark:text-slate-100 overflow-x-auto space-y-2">
          <MathFormula
            latex={String.raw`u(x) = f(x) + \lambda \int_a^b K(x,t) u(t)\,dt \quad (\text{Fredholm II}), \qquad u(x) = f(x) + \lambda \int_a^x K(x,t) u(t)\,dt \quad (\text{Volterra II})`}
            displayMode
          />
          <MathFormula
            latex={String.raw`(A^T A + \alpha I)\,u = A^T f \quad (\text{Fredholm I, Tikhonov regularization})`}
            displayMode
          />
        </div>
      </section>
    </div>
  );
}
