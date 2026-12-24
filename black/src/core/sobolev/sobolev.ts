import { factorial, solveLinearSystem } from '../math/linearAlgebra.ts';

export interface SobolevResult {
  ok: boolean;
  errorReason: string | null;
  m: number;
  space: 'L2m_seminorm';
  a: number;
  b: number;
  nodesUnit: number[];
  nodesMapped: number[];
  weightsUnit: number[];
  weightsMapped: number[];
  polynomialCoeffs: number[];
  normUnit: number;
  normMapped: number;
  peanoL2Norm: number;
  peanoMatchesNorm: boolean;
  residualInf: number;
  conditionEstimate: number;
  exactOnPolyDegree: number;
  momentMaxError: number;
  extremalCurve: Array<{ x: number; y: number }>;
  peanoCurve: Array<{ x: number; y: number }>;
  trapezoidalCheck: {
    applicable: boolean;
    expectedNorm: number | null;
    matchesTrapezoidal: boolean;
  };
  optimizedFromInitial?: {
    initialNorm: number;
    optimizedNorm: number;
    improvementPercent: number;
  };
}

function G_kernel(x: number, m: number): number {
  return Math.pow(Math.abs(x), 2 * m - 1) / (2 * factorial(2 * m - 1));
}

function F_rhs(x: number, m: number): number {
  return (Math.pow(x, 2 * m) + Math.pow(1 - x, 2 * m)) / (2 * factorial(2 * m));
}

/**
 * Peano kernel K_m(t) on [0, 1] for a quadrature formula exact on P_{m-1}:
 *   K_m(t) = (1/(m-1)!) * [ (1-t)^m / m - sum_beta C_beta (x_beta - t)_+^{m-1} ]
 * Satisfies ||K_m||_{L2(0,1)} === ||ell||_{L2^(m)(0,1)*}.
 */
function peanoKernel(t: number, nodes: number[], weights: number[], m: number): number {
  const f = factorial(m - 1);
  let term = Math.pow(1 - t, m) / m;
  for (let i = 0; i < nodes.length; i += 1) {
    const diff = nodes[i] - t;
    if (diff > 0) {
      term -= weights[i] * Math.pow(diff, m - 1);
    }
  }
  return term / f;
}

/**
 * Compute optimal quadrature formula in the seminormed Sobolev space L_2^(m)(0, 1)
 * for given distinct nodes 0 <= x_0 < x_1 < ... < x_N <= 1 with N + 1 >= m.
 * Maps weights by (b - a) and norm ||ell|| by (b - a)^(m + 1/2) on [a, b].
 */
export function solveSobolevOptimal(
  mRaw: number,
  nodesRaw: number[],
  a = 0,
  b = 1,
): SobolevResult {
  const m = Math.max(1, Math.min(5, Math.floor(mRaw)));
  const len = b - a;
  const fail = (reason: string): SobolevResult => ({
    ok: false,
    errorReason: reason,
    m,
    space: 'L2m_seminorm',
    a,
    b,
    nodesUnit: [],
    nodesMapped: [],
    weightsUnit: [],
    weightsMapped: [],
    polynomialCoeffs: [],
    normUnit: NaN,
    normMapped: NaN,
    peanoL2Norm: NaN,
    peanoMatchesNorm: false,
    residualInf: Infinity,
    conditionEstimate: Infinity,
    exactOnPolyDegree: m - 1,
    momentMaxError: Infinity,
    extremalCurve: [],
    peanoCurve: [],
    trapezoidalCheck: { applicable: false, expectedNorm: null, matchesTrapezoidal: false },
  });

  if (!Number.isFinite(len) || len <= 0) {
    return fail('Interval must satisfy a < b.');
  }

  // Sort & verify nodes are in [0, 1] (unit interval) and distinct
  const nodes = nodesRaw.slice().sort((p, q) => p - q);
  if (nodes.length < m) {
    return fail(`At least m = ${m} distinct nodes are required (received ${nodes.length}).`);
  }
  for (let i = 0; i < nodes.length; i += 1) {
    if (!Number.isFinite(nodes[i]) || nodes[i] < -1e-12 || nodes[i] > 1 + 1e-12) {
      return fail('Nodes on reference interval must lie in [0, 1].');
    }
    if (i > 0 && Math.abs(nodes[i] - nodes[i - 1]) < 1e-8) {
      return fail(`Nodes must be distinct (duplicate near x ≈ ${nodes[i].toFixed(6)}).`);
    }
  }

  const count = nodes.length; // N + 1
  const dim = count + m;
  const A: number[][] = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
  const rhs = new Array<number>(dim).fill(0);

  // Top block: sum_gamma C_gamma G(x_beta - x_gamma) + sum_{alpha=0}^{m-1} p_alpha x_beta^alpha = F(x_beta)
  for (let beta = 0; beta < count; beta += 1) {
    const xb = nodes[beta];
    for (let gamma = 0; gamma < count; gamma += 1) {
      A[beta][gamma] = G_kernel(xb - nodes[gamma], m);
    }
    for (let alpha = 0; alpha < m; alpha += 1) {
      A[beta][count + alpha] = Math.pow(xb, alpha);
    }
    rhs[beta] = F_rhs(xb, m);
  }

  // Bottom block: sum_gamma C_gamma x_gamma^alpha = 1 / (alpha + 1)
  for (let alpha = 0; alpha < m; alpha += 1) {
    for (let gamma = 0; gamma < count; gamma += 1) {
      A[count + alpha][gamma] = Math.pow(nodes[gamma], alpha);
    }
    rhs[count + alpha] = 1 / (alpha + 1);
  }

  const solved = solveLinearSystem(A, rhs, 1e-14);
  if (!solved.ok || !solved.solution) {
    return fail('Sobolev linear system is singular or severely ill-conditioned.');
  }

  const weightsUnit = solved.solution.slice(0, count);
  const polyCoeffs = solved.solution.slice(count);

  // Exact error functional norm squared in L_2^(m)(0,1):
  // ||ell||^2 = (-1)^m * [ sum_{b,g} C_b C_g G(x_b - x_g) - 2 sum_b C_b F(x_b) + 1/(2m+1)! ]
  let quadTerm = 0;
  let linTerm = 0;
  for (let i = 0; i < count; i += 1) {
    linTerm += weightsUnit[i] * F_rhs(nodes[i], m);
    for (let j = 0; j < count; j += 1) {
      quadTerm += weightsUnit[i] * weightsUnit[j] * G_kernel(nodes[i] - nodes[j], m);
    }
  }
  const constTerm = 1 / factorial(2 * m + 1);
  const signM = m % 2 === 0 ? 1 : -1;
  const normSqRaw = signM * (quadTerm - 2 * linTerm + constTerm);
  const normUnit = Math.sqrt(Math.max(0, normSqRaw));

  // Verify exactness on polynomials x^alpha, alpha = 0..m-1
  let momentMaxError = 0;
  for (let alpha = 0; alpha < m; alpha += 1) {
    let approx = 0;
    for (let i = 0; i < count; i += 1) {
      approx += weightsUnit[i] * Math.pow(nodes[i], alpha);
    }
    const err = Math.abs(approx - 1 / (alpha + 1));
    if (err > momentMaxError) momentMaxError = err;
  }

  // Compute Peano kernel curve & L2 norm via fine midpoint rule (verify ||K_m|| == ||ell||)
  const peanoCurve: Array<{ x: number; y: number }> = [];
  const pSamples = 400;
  let peanoSq = 0;
  for (let i = 0; i < pSamples; i += 1) {
    const t = (i + 0.5) / pSamples;
    const kv = peanoKernel(t, nodes, weightsUnit, m);
    peanoSq += kv * kv;
    if (i % 2 === 0) {
      peanoCurve.push({ x: a + t * len, y: kv });
    }
  }
  const peanoL2Norm = Math.sqrt(peanoSq / pSamples);
  const peanoMatchesNorm =
    Math.abs(peanoL2Norm - normUnit) <= 2e-2 * Math.max(1e-6, normUnit);

  // Extremal function via Riesz representer (vanishes at all nodes x_beta):
  // u*(x) = (-1)^m * [ F(x) - sum_beta C_beta G(x - x_beta) - P_{m-1}(x) ]
  const extremalCurve: Array<{ x: number; y: number }> = [];
  const eSamples = 180;
  for (let i = 0; i <= eSamples; i += 1) {
    const x = i / eSamples;
    let val = F_rhs(x, m);
    for (let j = 0; j < count; j += 1) {
      val -= weightsUnit[j] * G_kernel(x - nodes[j], m);
    }
    for (let alpha = 0; alpha < m; alpha += 1) {
      val -= polyCoeffs[alpha] * Math.pow(x, alpha);
    }
    extremalCurve.push({ x: a + x * len, y: signM * val });
  }

  // Map to [a, b]: weights *= (b - a), norm *= (b - a)^(m + 1/2)
  const nodesMapped = nodes.map((x) => a + x * len);
  const weightsMapped = weightsUnit.map((w) => w * len);
  const normMapped = normUnit * Math.pow(len, m + 0.5);

  // Mandatory check: m = 1 with equidistant nodes including endpoints 0 and 1 gives trapezoidal rule & ||ell|| = h / sqrt(12)
  let trapezoidalCheck: SobolevResult['trapezoidalCheck'] = {
    applicable: false,
    expectedNorm: null,
    matchesTrapezoidal: false,
  };
  if (m === 1 && count >= 2 && Math.abs(nodes[0]) < 1e-9 && Math.abs(nodes[count - 1] - 1) < 1e-9) {
    const h = 1 / (count - 1);
    let uniform = true;
    for (let i = 1; i < count; i += 1) {
      if (Math.abs(nodes[i] - nodes[i - 1] - h) > 1e-7) uniform = false;
    }
    if (uniform) {
      const expectedNorm = h / Math.sqrt(12);
      let weightsOk = true;
      for (let i = 0; i < count; i += 1) {
        const expectedW = i === 0 || i === count - 1 ? 0.5 * h : h;
        if (Math.abs(weightsUnit[i] - expectedW) > 1e-6) weightsOk = false;
      }
      trapezoidalCheck = {
        applicable: true,
        expectedNorm,
        matchesTrapezoidal: weightsOk && Math.abs(normUnit - expectedNorm) < 1e-6,
      };
    }
  }

  return {
    ok: true,
    errorReason: null,
    m,
    space: 'L2m_seminorm',
    a,
    b,
    nodesUnit: nodes,
    nodesMapped,
    weightsUnit,
    weightsMapped,
    polynomialCoeffs: polyCoeffs,
    normUnit,
    normMapped,
    peanoL2Norm,
    peanoMatchesNorm,
    residualInf: solved.residualInf,
    conditionEstimate: solved.conditionEstimate,
    exactOnPolyDegree: m - 1,
    momentMaxError,
    extremalCurve,
    peanoCurve,
    trapezoidalCheck,
  };
}

/**
 * Joint optimization of interior nodes and weights in L_2^(m)(0,1)
 * via coordinate search minimizing ||ell||. Kept distinct from fixed-node solve.
 */
export function optimizeSobolevNodesAndWeights(
  mRaw: number,
  initialNodes: number[],
  a = 0,
  b = 1,
  iterations = 18,
): SobolevResult {
  const initial = solveSobolevOptimal(mRaw, initialNodes, a, b);
  if (!initial.ok) return initial;

  const nodes = initial.nodesUnit.slice();
  let best = initial;
  let step = 0.04;

  for (let iter = 0; iter < iterations; iter += 1) {
    let improved = false;
    for (let i = 0; i < nodes.length; i += 1) {
      // Allow moving endpoints inward as well for optimal free-node formulas!
      const lo = i === 0 ? 0 : nodes[i - 1] + 0.015;
      const hi = i === nodes.length - 1 ? 1 : nodes[i + 1] - 0.015;
      for (const dir of [-1, 1]) {
        const candX = Math.max(lo, Math.min(hi, nodes[i] + dir * step));
        if (Math.abs(candX - nodes[i]) < 1e-5) continue;
        const trial = nodes.slice();
        trial[i] = candX;
        const res = solveSobolevOptimal(mRaw, trial, a, b);
        if (res.ok && res.normUnit < best.normUnit - 1e-10) {
          nodes[i] = candX;
          best = res;
          improved = true;
        }
      }
    }
    if (!improved) step *= 0.5;
    if (step < 1e-4) break;
  }

  return {
    ...best,
    optimizedFromInitial: {
      initialNorm: initial.normMapped,
      optimizedNorm: best.normMapped,
      improvementPercent:
        initial.normMapped > 0
          ? ((initial.normMapped - best.normMapped) / initial.normMapped) * 100
          : 0,
    },
  };
}
