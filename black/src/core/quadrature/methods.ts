import { evaluateAst, evaluateBound, parseExpression, type AstNode } from '../parser/index.ts';
import {
  gaussChebyshevNodesWeights,
  gaussHermiteNodesWeights,
  gaussLaguerreNodesWeights,
  gaussLegendreNodesWeights,
} from '../math/linearAlgebra.ts';

export type QuadratureMethodId =
  | 'left_rectangle'
  | 'right_rectangle'
  | 'midpoint'
  | 'trapezoidal'
  | 'simpson_13'
  | 'simpson_38'
  | 'romberg'
  | 'clenshaw_curtis'
  | 'gauss_legendre'
  | 'gauss_kronrod'
  | 'adaptive_simpson'
  | 'tanh_sinh'
  | 'monte_carlo'
  | 'sobol_qmc';

export type WeightedMethodId =
  | 'gauss_chebyshev'
  | 'gauss_hermite'
  | 'gauss_laguerre';

export interface QuadratureMethodMeta {
  id: QuadratureMethodId;
  group: 'classical' | 'modern';
  defaultN: number;
  constraint?: 'even' | 'mult3' | 'none';
  handlesEndpointSingularity?: boolean;
  stochastic?: boolean;
}

export const ALL_QUADRATURE_METHODS: readonly QuadratureMethodMeta[] = [
  { id: 'left_rectangle', group: 'classical', defaultN: 64, constraint: 'none' },
  { id: 'right_rectangle', group: 'classical', defaultN: 64, constraint: 'none' },
  { id: 'midpoint', group: 'classical', defaultN: 64, constraint: 'none' },
  { id: 'trapezoidal', group: 'classical', defaultN: 64, constraint: 'none' },
  { id: 'simpson_13', group: 'classical', defaultN: 64, constraint: 'even' },
  { id: 'simpson_38', group: 'classical', defaultN: 60, constraint: 'mult3' },
  { id: 'romberg', group: 'modern', defaultN: 6, constraint: 'none' },
  { id: 'clenshaw_curtis', group: 'modern', defaultN: 32, constraint: 'none' },
  { id: 'gauss_legendre', group: 'modern', defaultN: 16, constraint: 'none' },
  { id: 'gauss_kronrod', group: 'modern', defaultN: 15, constraint: 'none' },
  { id: 'adaptive_simpson', group: 'modern', defaultN: 64, constraint: 'none' },
  {
    id: 'tanh_sinh',
    group: 'modern',
    defaultN: 64,
    constraint: 'none',
    handlesEndpointSingularity: true,
  },
  { id: 'monte_carlo', group: 'modern', defaultN: 4096, constraint: 'none', stochastic: true },
  { id: 'sobol_qmc', group: 'modern', defaultN: 4096, constraint: 'none', stochastic: true },
];

export interface MethodRunResult {
  methodId: QuadratureMethodId;
  ok: boolean;
  value: number | null;
  errorReason: string | null;
  parameters: string;
  evaluationCount: number;
  elapsedMs: number;
  referenceValue: number | null;
  referenceMethod: string;
  empiricalError: number | null;
  relativeError: number | null;
  relativeWarning: boolean;
  theoreticalBound: number | null;
  confidenceHalfWidth: number | null;
  verificationStatus: 'verified' | 'warning' | 'unverified' | 'failed';
}

export interface WeightedRunResult {
  methodId: WeightedMethodId;
  ok: boolean;
  value: number | null;
  errorReason: string | null;
  order: number;
  weightFormulaLatex: string;
  domainLatex: string;
  elapsedMs: number;
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

// Deterministic Mulberry32 PRNG for reproducible Monte Carlo results
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1D Sobol / Van der Corput base-2 radical inverse sequence
function sobol1D(index: number): number {
  let n = index;
  let result = 0;
  let denom = 1;
  while (n > 0) {
    denom *= 2;
    result += (n % 2) / denom;
    n = Math.floor(n / 2);
  }
  return result;
}

function makeEvaluator(ast: AstNode, variable: string) {
  let evals = 0;
  return {
    evalAt(x: number) {
      evals += 1;
      return evaluateAst(ast, { [variable]: x });
    },
    getCount() {
      return evals;
    },
  };
}

// Detect interior poles (like tan(2x) at pi/4) without rejecting integrable endpoint singularities
function checkInteriorPole(
  ast: AstNode,
  variable: string,
  a: number,
  b: number,
): string | null {
  const steps = 512;
  const h = (b - a) / steps;
  let prevX: number | null = null;
  let prevY: number | null = null;

  for (let i = 1; i < steps; i += 1) {
    const x = a + i * h;
    const r = evaluateAst(ast, { [variable]: x });
    if (!r.ok) {
      return `${r.message} (at ${variable} ≈ ${x.toPrecision(6)})`;
    }
    if (Math.abs(r.value) > 1e9) {
      return `Unbounded pole detected near ${variable} ≈ ${x.toPrecision(6)}.`;
    }
    if (
      prevX !== null &&
      prevY !== null &&
      prevY * r.value < 0 &&
      Math.max(Math.abs(prevY), Math.abs(r.value)) > 25 &&
      Math.abs(r.value - prevY) / h > 1e4
    ) {
      let lo = prevX;
      let hi = x;
      let loY = prevY;
      for (let it = 0; it < 28; it += 1) {
        const mid = 0.5 * (lo + hi);
        const mr = evaluateAst(ast, { [variable]: mid });
        if (!mr.ok || Math.abs(mr.value) > 1e6) {
          return `Vertical asymptote / pole detected near ${variable} ≈ ${mid.toPrecision(6)}.`;
        }
        if (loY * mr.value < 0) hi = mid;
        else {
          lo = mid;
          loY = mr.value;
        }
      }
      const fc = evaluateAst(ast, { [variable]: 0.5 * (lo + hi) });
      if (!fc.ok || Math.abs(fc.value) > 1e4) {
        return `Vertical asymptote / pole detected near ${variable} ≈ ${(0.5 * (lo + hi)).toPrecision(6)}.`;
      }
    }
    prevX = x;
    prevY = r.value;
  }
  return null;
}

// Reference quadrature using Tanh-Sinh (for endpoint singularities) or high-order Gauss-Legendre
function computeIndependentReference(
  methodId: QuadratureMethodId,
  ast: AstNode,
  variable: string,
  a: number,
  b: number,
  exactValue: number | null,
): { value: number | null; name: string } {
  if (exactValue !== null && Number.isFinite(exactValue)) {
    return { value: exactValue, name: 'analytical_exact' };
  }
  const ev = makeEvaluator(ast, variable);
  const useTanhSinh = methodId === 'gauss_legendre' || methodId === 'gauss_kronrod';

  if (useTanhSinh) {
    const ts = runTanhSinh(ev.evalAt, a, b, 6, 1e-11);
    return ts.ok
      ? { value: ts.value, name: 'tanh_sinh_ref' }
      : { value: null, name: 'tanh_sinh_ref' };
  }

  // Composite 32-point Gauss-Legendre over 32 panels (1024 points)
  const { nodes, weights } = gaussLegendreNodesWeights(32);
  const panels = 32;
  const pw = (b - a) / panels;
  let total = 0;
  for (let p = 0; p < panels; p += 1) {
    const x0 = a + p * pw;
    const mid = x0 + 0.5 * pw;
    const half = 0.5 * pw;
    let sum = 0;
    for (let k = 0; k < nodes.length; k += 1) {
      const r = ev.evalAt(mid + half * nodes[k]);
      if (!r.ok) {
        // Fallback to Tanh-Sinh for endpoint singularities
        const ts = runTanhSinh(ev.evalAt, a, b, 6, 1e-11);
        return ts.ok
          ? { value: ts.value, name: 'tanh_sinh_ref' }
          : { value: null, name: 'composite_gl32x32' };
      }
      sum += weights[k] * r.value;
    }
    total += half * sum;
  }
  return { value: total, name: 'composite_gl32x32' };
}

function runTanhSinh(
  evalAt: (x: number) => ReturnType<typeof evaluateAst>,
  a: number,
  b: number,
  maxLevels = 6,
  tol = 1e-10,
): { ok: true; value: number } | { ok: false; message: string } {
  const half = 0.5 * (b - a);
  const mid = 0.5 * (b + a);
  const pi2 = Math.PI * 0.5;
  let h = 1.0;
  let prev = 0;

  // Center point t = 0
  const r0 = evalAt(mid);
  if (!r0.ok) return { ok: false, message: r0.message };
  let sum = r0.value * pi2;

  for (let level = 1; level <= maxLevels; level += 1) {
    h *= 0.5;
    let levelSum = 0;
    const step = level === 1 ? 1 : 2;
    for (let k = 1; k <= 200; k += step) {
      const t = k * h;
      const sh = Math.sinh(t);
      const ch = Math.cosh(t);
      const u = pi2 * sh;
      if (u > 18) break; // Weight vanishes below machine epsilon
      const coshU = Math.cosh(u);
      const w = (pi2 * ch) / (coshU * coshU);
      const delta = half / Math.exp(u) / coshU; // numerically stable 1 - tanh(u)
      if (delta <= 1e-15 || w <= 1e-15) break;

      const xp = b - delta;
      const xm = a + delta;
      const rp = evalAt(xp);
      const rm = evalAt(xm);
      if (!rp.ok || !rm.ok) {
        if (delta < 1e-12) break;
        return { ok: false, message: (!rp.ok ? rp.message : !rm.ok ? rm.message : 'Domain error') };
      }
      const contrib = w * (rp.value + rm.value);
      if (!Number.isFinite(contrib)) break;
      levelSum += contrib;
    }
    sum += levelSum;
    const est = half * h * sum;
    if (level >= 3 && Math.abs(est - prev) <= tol * Math.max(1, Math.abs(est))) {
      return { ok: true, value: est };
    }
    prev = est;
  }

  return Number.isFinite(prev)
    ? { ok: true, value: prev }
    : { ok: false, message: 'Tanh-sinh did not converge to a finite value.' };
}

function estimateMaxDerivative(
  ast: AstNode,
  variable: string,
  a: number,
  b: number,
  order: 1 | 2,
): number | null {
  const len = b - a;
  if (len <= 0) return 0;
  const eps = Math.max(len * 1e-4, 1e-6);
  let maxVal = 0;
  const samples = 100;
  for (let i = 1; i < samples; i += 1) {
    const x = a + (len * i) / samples;
    if (x - eps < a || x + eps > b) continue;
    const l = evaluateAst(ast, { [variable]: x - eps });
    const r = evaluateAst(ast, { [variable]: x + eps });
    if (!l.ok || !r.ok) return null;
    if (order === 1) {
      const d1 = Math.abs((r.value - l.value) / (2 * eps));
      if (Number.isFinite(d1) && d1 > maxVal) maxVal = d1;
    } else {
      const m = evaluateAst(ast, { [variable]: x });
      if (!m.ok) return null;
      const d2 = Math.abs((r.value - 2 * m.value + l.value) / (eps * eps));
      if (Number.isFinite(d2) && d2 > maxVal) maxVal = d2;
    }
  }
  return maxVal;
}

export function runQuadratureMethod(
  methodId: QuadratureMethodId,
  expression: string,
  lowerBoundRaw: string,
  upperBoundRaw: string,
  nRaw: number,
  exactValue: number | null = null,
  variable = 'x',
): MethodRunResult {
  const started = nowMs();
  const fail = (reason: string, params = `N=${nRaw}`): MethodRunResult => ({
    methodId,
    ok: false,
    value: null,
    errorReason: reason,
    parameters: params,
    evaluationCount: 0,
    elapsedMs: nowMs() - started,
    referenceValue: exactValue,
    referenceMethod: exactValue !== null ? 'analytical_exact' : 'none',
    empiricalError: null,
    relativeError: null,
    relativeWarning: false,
    theoreticalBound: null,
    confidenceHalfWidth: null,
    verificationStatus: 'failed',
  });

  const parsed = parseExpression(expression, { allowedVariables: [variable] });
  if (!parsed.ok) return fail(parsed.error.message);

  const loRes = evaluateBound(lowerBoundRaw);
  if (!loRes.ok) return fail(`Lower bound: ${loRes.message}`);
  const hiRes = evaluateBound(upperBoundRaw);
  if (!hiRes.ok) return fail(`Upper bound: ${hiRes.message}`);

  const reversed = hiRes.value < loRes.value;
  const a = reversed ? hiRes.value : loRes.value;
  const b = reversed ? loRes.value : hiRes.value;
  const sign = reversed ? -1 : 1;
  const n = Math.floor(nRaw);

  if (!Number.isInteger(n) || n < 1 || n > 50000) {
    return fail('N must be an integer between 1 and 50,000.');
  }

  // Enforce Simpson constraints explicitly
  if (methodId === 'simpson_13' && n % 2 !== 0) {
    return fail(`Simpson 1/3 requires even N (received odd N=${n}).`);
  }
  if (methodId === 'simpson_38' && n % 3 !== 0) {
    return fail(`Simpson 3/8 requires N divisible by 3 (received N=${n}).`);
  }

  // Guard interior poles (like tan(2x) near pi/4)
  if (b > a) {
    const poleErr = checkInteriorPole(parsed.ast, variable, a, b);
    if (poleErr) return fail(poleErr);
  }

  const ev = makeEvaluator(parsed.ast, variable);
  const h = (b - a) / n;
  let value = 0;
  let paramsStr = `N=${n}, h=${h.toExponential(2)}`;
  let theoreticalBound: number | null = null;
  let confidenceHalfWidth: number | null = null;

  try {
    if (b === a) {
      value = 0;
      paramsStr = 'a = b';
    } else if (methodId === 'left_rectangle') {
      let s = 0;
      for (let i = 0; i < n; i += 1) {
        const r = ev.evalAt(a + i * h);
        if (!r.ok) return fail(`Endpoint/domain error: ${r.message}`, paramsStr);
        s += r.value;
      }
      value = sign * h * s;
      const m1 = estimateMaxDerivative(parsed.ast, variable, a, b, 1);
      if (m1 !== null) theoreticalBound = (Math.pow(b - a, 2) / (2 * n)) * m1;
    } else if (methodId === 'right_rectangle') {
      let s = 0;
      for (let i = 1; i <= n; i += 1) {
        const r = ev.evalAt(a + i * h);
        if (!r.ok) return fail(`Endpoint/domain error: ${r.message}`, paramsStr);
        s += r.value;
      }
      value = sign * h * s;
      const m1 = estimateMaxDerivative(parsed.ast, variable, a, b, 1);
      if (m1 !== null) theoreticalBound = (Math.pow(b - a, 2) / (2 * n)) * m1;
    } else if (methodId === 'midpoint') {
      let s = 0;
      for (let i = 0; i < n; i += 1) {
        const r = ev.evalAt(a + (i + 0.5) * h);
        if (!r.ok) return fail(`Domain error: ${r.message}`, paramsStr);
        s += r.value;
      }
      value = sign * h * s;
      const m2 = estimateMaxDerivative(parsed.ast, variable, a, b, 2);
      if (m2 !== null) theoreticalBound = (Math.pow(b - a, 3) / (24 * n * n)) * m2;
    } else if (methodId === 'trapezoidal') {
      const fa = ev.evalAt(a);
      const fb = ev.evalAt(b);
      if (!fa.ok || !fb.ok) {
        return fail('Endpoint singularity/domain error. Use midpoint, Gauss-Legendre, or Tanh-Sinh.', paramsStr);
      }
      let s = 0.5 * (fa.value + fb.value);
      for (let i = 1; i < n; i += 1) {
        const r = ev.evalAt(a + i * h);
        if (!r.ok) return fail(r.message, paramsStr);
        s += r.value;
      }
      value = sign * h * s;
      const m2 = estimateMaxDerivative(parsed.ast, variable, a, b, 2);
      if (m2 !== null) theoreticalBound = (Math.pow(b - a, 3) / (12 * n * n)) * m2;
    } else if (methodId === 'simpson_13') {
      const fa = ev.evalAt(a);
      const fb = ev.evalAt(b);
      if (!fa.ok || !fb.ok) {
        return fail('Endpoint singularity/domain error. Try Tanh-Sinh or Gauss-Legendre.', paramsStr);
      }
      let s = fa.value + fb.value;
      for (let i = 1; i < n; i += 1) {
        const r = ev.evalAt(a + i * h);
        if (!r.ok) return fail(r.message, paramsStr);
        s += (i % 2 === 1 ? 4 : 2) * r.value;
      }
      value = sign * (h / 3) * s;
    } else if (methodId === 'simpson_38') {
      const fa = ev.evalAt(a);
      const fb = ev.evalAt(b);
      if (!fa.ok || !fb.ok) {
        return fail('Endpoint singularity/domain error. Try Tanh-Sinh or Gauss-Legendre.', paramsStr);
      }
      let s = fa.value + fb.value;
      for (let i = 1; i < n; i += 1) {
        const r = ev.evalAt(a + i * h);
        if (!r.ok) return fail(r.message, paramsStr);
        s += (i % 3 === 0 ? 2 : 3) * r.value;
      }
      value = sign * ((3 * h) / 8) * s;
    } else if (methodId === 'romberg') {
      const depth = Math.max(2, Math.min(10, Math.round(n <= 10 ? n : Math.log2(n))));
      paramsStr = `levels=${depth} (max N=${Math.pow(2, depth - 1)})`;
      const fa = ev.evalAt(a);
      const fb = ev.evalAt(b);
      if (!fa.ok || !fb.ok) return fail('Endpoint singularity/domain error.', paramsStr);
      const R: number[][] = Array.from({ length: depth }, () => new Array<number>(depth).fill(0));
      R[0][0] = 0.5 * (b - a) * (fa.value + fb.value);
      for (let i = 1; i < depth; i += 1) {
        const sub = Math.pow(2, i);
        const step = (b - a) / sub;
        let sum = 0;
        for (let k = 1; k < sub; k += 2) {
          const r = ev.evalAt(a + k * step);
          if (!r.ok) return fail(r.message, paramsStr);
          sum += r.value;
        }
        R[i][0] = 0.5 * R[i - 1][0] + step * sum;
        for (let j = 1; j <= i; j += 1) {
          const p4 = Math.pow(4, j);
          R[i][j] = (p4 * R[i][j - 1] - R[i - 1][j - 1]) / (p4 - 1);
        }
      }
      value = sign * R[depth - 1][depth - 1];
    } else if (methodId === 'clenshaw_curtis') {
      const order = Math.max(2, Math.min(256, n));
      paramsStr = `nodes=${order + 1}`;
      const half = 0.5 * (b - a);
      const mid = 0.5 * (b + a);
      const f = new Array<number>(order + 1);
      for (let j = 0; j <= order; j += 1) {
        const theta = (j * Math.PI) / order;
        const x = mid + half * Math.cos(theta);
        const r = ev.evalAt(x);
        if (!r.ok) return fail('Endpoint singularity/domain error for Clenshaw-Curtis.', paramsStr);
        f[j] = r.value;
      }
      // Compute Chebyshev cosine series coefficients a_k
      let integral = 0;
      for (let k = 0; k <= order; k += 2) {
        let sum = 0.5 * f[0] + 0.5 * f[order] * (k % 2 === 0 ? 1 : -1);
        for (let j = 1; j < order; j += 1) {
          sum += f[j] * Math.cos((j * k * Math.PI) / order);
        }
        let ak = (2 / order) * sum;
        if (k === 0 || k === order) ak *= 0.5;
        // Exact integral of T_k(x) over [-1, 1] is 2 / (1 - k^2) for even k
        integral += ak * (2 / (1 - k * k));
      }
      value = sign * half * integral;
    } else if (methodId === 'gauss_legendre') {
      const order = Math.max(1, Math.min(64, n));
      paramsStr = `order=${order}`;
      const { nodes, weights } = gaussLegendreNodesWeights(order);
      const half = 0.5 * (b - a);
      const mid = 0.5 * (b + a);
      let s = 0;
      for (let k = 0; k < order; k += 1) {
        const r = ev.evalAt(mid + half * nodes[k]);
        if (!r.ok) return fail(r.message, paramsStr);
        s += weights[k] * r.value;
      }
      value = sign * half * s;
    } else if (methodId === 'gauss_kronrod') {
      // Composite Gauss-Kronrod style comparison using G(n) vs G(2n+1) pair
      const gOrder = Math.max(3, Math.min(31, n));
      const kOrder = 2 * gOrder + 1;
      paramsStr = `G${gOrder} / K${kOrder}`;
      const gl = gaussLegendreNodesWeights(gOrder);
      const gk = gaussLegendreNodesWeights(kOrder);
      const half = 0.5 * (b - a);
      const mid = 0.5 * (b + a);
      let sg = 0;
      let sk = 0;
      for (let i = 0; i < gl.nodes.length; i += 1) {
        const r = ev.evalAt(mid + half * gl.nodes[i]);
        if (!r.ok) return fail(r.message, paramsStr);
        sg += gl.weights[i] * r.value;
      }
      for (let i = 0; i < gk.nodes.length; i += 1) {
        const r = ev.evalAt(mid + half * gk.nodes[i]);
        if (!r.ok) return fail(r.message, paramsStr);
        sk += gk.weights[i] * r.value;
      }
      value = sign * half * sk;
      confidenceHalfWidth = Math.abs(half * (sk - sg));
    } else if (methodId === 'adaptive_simpson') {
      const tol = 1e-8;
      const maxDepth = 14;
      paramsStr = `tol=${tol.toExponential(0)}, maxDepth=${maxDepth}`;
      const fa = ev.evalAt(a);
      const fb = ev.evalAt(b);
      const fm = ev.evalAt(0.5 * (a + b));
      if (!fa.ok || !fb.ok || !fm.ok) {
        return fail('Endpoint singularity/domain error for Adaptive Simpson.', paramsStr);
      }
      const simpsonStep = (x0: number, x1: number, f0: number, f1: number, fmid: number) =>
        ((x1 - x0) / 6) * (f0 + 4 * fmid + f1);

      const recurse = (
        x0: number,
        x1: number,
        f0: number,
        f1: number,
        fmid: number,
        whole: number,
        eps: number,
        depth: number,
      ): number => {
        if (ev.getCount() > 30000) throw new Error('Evaluation budget exceeded.');
        const xm = 0.5 * (x0 + x1);
        const lm = 0.5 * (x0 + xm);
        const rm = 0.5 * (xm + x1);
        const rL = ev.evalAt(lm);
        const rR = ev.evalAt(rm);
        if (!rL.ok || !rR.ok) throw new Error('Domain error inside adaptive subdivision.');
        const left = simpsonStep(x0, xm, f0, fmid, rL.value);
        const right = simpsonStep(xm, x1, fmid, f1, rR.value);
        const delta = left + right - whole;
        if (depth <= 0 || Math.abs(delta) <= 15 * eps) {
          return left + right + delta / 15;
        }
        return (
          recurse(x0, xm, f0, fmid, rL.value, left, eps / 2, depth - 1) +
          recurse(xm, x1, fmid, f1, rR.value, right, eps / 2, depth - 1)
        );
      };

      const whole = simpsonStep(a, b, fa.value, fb.value, fm.value);
      value = sign * recurse(a, b, fa.value, fb.value, fm.value, whole, tol, maxDepth);
    } else if (methodId === 'tanh_sinh') {
      const levels = Math.max(3, Math.min(7, n <= 7 ? n : 6));
      paramsStr = `levels=${levels} (double-exponential)`;
      const ts = runTanhSinh(ev.evalAt, a, b, levels, 1e-11);
      if (!ts.ok) return fail(ts.message, paramsStr);
      value = sign * ts.value;
    } else if (methodId === 'monte_carlo') {
      const samples = Math.max(16, Math.min(50000, n));
      paramsStr = `samples=${samples}, seed=42 (95% CI)`;
      const rand = mulberry32(42);
      let mean = 0;
      let m2 = 0;
      for (let i = 1; i <= samples; i += 1) {
        const x = a + (b - a) * rand();
        const r = ev.evalAt(x);
        if (!r.ok) return fail(r.message, paramsStr);
        const delta = r.value - mean;
        mean += delta / i;
        m2 += delta * (r.value - mean);
      }
      const variance = samples > 1 ? m2 / (samples - 1) : 0;
      const se = (b - a) * Math.sqrt(variance / samples);
      value = sign * (b - a) * mean;
      confidenceHalfWidth = 1.96 * se;
    } else if (methodId === 'sobol_qmc') {
      const samples = Math.max(16, Math.min(50000, n));
      paramsStr = `samples=${samples} (Van der Corput / Sobol 1D)`;
      let mean = 0;
      let m2 = 0;
      for (let i = 1; i <= samples; i += 1) {
        const u = sobol1D(i);
        const x = a + (b - a) * u;
        const r = ev.evalAt(x);
        if (!r.ok) return fail(r.message, paramsStr);
        const delta = r.value - mean;
        mean += delta / i;
        m2 += delta * (r.value - mean);
      }
      const variance = samples > 1 ? m2 / (samples - 1) : 0;
      confidenceHalfWidth = (b - a) * Math.sqrt(variance / samples);
      value = sign * (b - a) * mean;
    }
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Computation failed.', paramsStr);
  }

  if (!Number.isFinite(value)) {
    return fail('Non-finite quadrature result (NaN or Infinity).', paramsStr);
  }

  const ref = computeIndependentReference(methodId, parsed.ast, variable, a, b, exactValue);
  const refVal = ref.value !== null ? sign * ref.value * (exactValue !== null ? sign : 1) : null;
  const empiricalError = refVal !== null ? Math.abs(value - refVal) : null;
  const nearZeroRef = refVal !== null && Math.abs(refVal) < 1e-10;
  const relativeError =
    empiricalError !== null && refVal !== null && !nearZeroRef
      ? empiricalError / Math.abs(refVal)
      : null;

  let verificationStatus: MethodRunResult['verificationStatus'] = 'unverified';
  if (refVal !== null && empiricalError !== null) {
    if (nearZeroRef) {
      verificationStatus = empiricalError < 1e-3 ? 'verified' : 'warning';
    } else if (relativeError !== null && relativeError <= 1e-2) {
      verificationStatus = 'verified';
    } else {
      verificationStatus = 'warning';
    }
  }

  return {
    methodId,
    ok: true,
    value,
    errorReason: null,
    parameters: paramsStr,
    evaluationCount: ev.getCount(),
    elapsedMs: nowMs() - started,
    referenceValue: refVal,
    referenceMethod: ref.name,
    empiricalError,
    relativeError,
    relativeWarning: nearZeroRef,
    theoreticalBound,
    confidenceHalfWidth,
    verificationStatus,
  };
}

export function runWeightedQuadrature(
  methodId: WeightedMethodId,
  expression: string,
  orderRaw: number,
  variable = 'x',
): WeightedRunResult {
  const started = nowMs();
  const order = Math.max(2, Math.min(48, Math.floor(orderRaw)));

  const weightMeta: Record<WeightedMethodId, { w: string; d: string }> = {
    gauss_chebyshev: { w: '\\frac{1}{\\sqrt{1-x^2}}', d: '[-1, 1]' },
    gauss_hermite: { w: 'e^{-x^2}', d: '(-\\infty, +\\infty)' },
    gauss_laguerre: { w: 'e^{-x}', d: '[0, +\\infty)' },
  };

  const parsed = parseExpression(expression, { allowedVariables: [variable] });
  if (!parsed.ok) {
    return {
      methodId,
      ok: false,
      value: null,
      errorReason: parsed.error.message,
      order,
      weightFormulaLatex: weightMeta[methodId].w,
      domainLatex: weightMeta[methodId].d,
      elapsedMs: nowMs() - started,
    };
  }

  const nw =
    methodId === 'gauss_chebyshev'
      ? gaussChebyshevNodesWeights(order)
      : methodId === 'gauss_hermite'
        ? gaussHermiteNodesWeights(order)
        : gaussLaguerreNodesWeights(order);

  let sum = 0;
  for (let i = 0; i < nw.nodes.length; i += 1) {
    const r = evaluateAst(parsed.ast, { [variable]: nw.nodes[i] });
    if (!r.ok) {
      return {
        methodId,
        ok: false,
        value: null,
        errorReason: `${r.message} (at node x ≈ ${nw.nodes[i].toPrecision(6)})`,
        order,
        weightFormulaLatex: weightMeta[methodId].w,
        domainLatex: weightMeta[methodId].d,
        elapsedMs: nowMs() - started,
      };
    }
    sum += nw.weights[i] * r.value;
  }

  return {
    methodId,
    ok: true,
    value: sum,
    errorReason: null,
    order,
    weightFormulaLatex: weightMeta[methodId].w,
    domainLatex: weightMeta[methodId].d,
    elapsedMs: nowMs() - started,
  };
}
