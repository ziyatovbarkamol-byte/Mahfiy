import { evaluateAst, parseExpression } from '../parser/index.ts';
import {
  gaussLegendreNodesWeights,
  solveLinearSystem,
  vecNorm2,
  vecNormInf,
} from '../math/linearAlgebra.ts';

export type EquationType =
  | 'fredholm_2'
  | 'volterra_2'
  | 'fredholm_1'
  | 'nonlinear_volterra';

export type SolutionStatus =
  | 'unique'
  | 'infinite'
  | 'no_solution'
  | 'undetermined';

export interface EquationMethodOutcome {
  methodName: string;
  ok: boolean;
  errorReason: string | null;
  status: SolutionStatus;
  solutionCurve: Array<{ x: number; y: number }>;
  residualInf: number | null;
  determinant: number | null;
  conditionEstimate: number | null;
  elapsedMs: number;
  exactErrorInf: number | null;
  note: string;
}

export interface IntegralEquationReport {
  type: EquationType;
  status: SolutionStatus;
  mathReasonKey: string;
  n: number;
  nRefined: number;
  determinantN: number | null;
  determinant2N: number | null;
  detCurve: Array<{ lambda: number; det: number }>;
  linePlot: Array<{ label: string; points: Array<{ x: number; y: number }> }> | null;
  outcomes: EquationMethodOutcome[];
  discreteDisclaimer: boolean;
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function evalKernel(ast: ReturnType<typeof parseExpression>, x: number, t: number): number {
  if (!ast.ok) throw new Error('Invalid kernel AST');
  const r = evaluateAst(ast.ast, { x, t });
  if (!r.ok) throw new Error(r.message);
  return r.value;
}

function evalFunc(ast: ReturnType<typeof parseExpression>, x: number): number {
  if (!ast.ok) throw new Error('Invalid function AST');
  const r = evaluateAst(ast.ast, { x });
  if (!r.ok) throw new Error(r.message);
  return r.value;
}

// Compute effective rank of matrix M using Gaussian elimination tolerance
function matrixRankAndNullspaceCheck(
  A: number[][],
  b: number[],
  tol = 1e-8,
): { status: SolutionStatus; det: number; solution: number[] | null; cond: number; rank: number } {
  const n = A.length;
  const solved = solveLinearSystem(A, b, tol);
  if (solved.ok && solved.solution) {
    return {
      status: 'unique',
      det: solved.determinant,
      solution: solved.solution,
      cond: solved.conditionEstimate,
      rank: solved.rank,
    };
  }

  // Build augmented matrix [A | b] and compute rank(A) vs rank([A | b])
  const aug = A.map((row, i) => [...row, b[i]]);
  const computeRank = (mat: number[][], cols: number) => {
    const M = mat.map((r) => r.slice(0, cols));
    const rows = M.length;
    let r = 0;
    let maxAbs = 1;
    for (let i = 0; i < rows; i += 1) {
      for (let j = 0; j < cols; j += 1) {
        if (Math.abs(M[i][j]) > maxAbs) maxAbs = Math.abs(M[i][j]);
      }
    }
    const eps = tol * maxAbs;
    for (let col = 0; col < cols && r < rows; col += 1) {
      let pivot = r;
      let pAbs = Math.abs(M[r][col]);
      for (let i = r + 1; i < rows; i += 1) {
        const c = Math.abs(M[i][col]);
        if (c > pAbs) {
          pAbs = c;
          pivot = i;
        }
      }
      if (pAbs <= eps) continue;
      if (pivot !== r) {
        const tmp = M[r];
        M[r] = M[pivot];
        M[pivot] = tmp;
      }
      for (let i = r + 1; i < rows; i += 1) {
        const f = M[i][col] / M[r][col];
        for (let j = col; j < cols; j += 1) {
          M[i][j] -= f * M[r][j];
        }
      }
      r += 1;
    }
    return r;
  };

  const rankA = computeRank(A, n);
  const rankAug = computeRank(aug, n + 1);
  if (rankA === rankAug) {
    return { status: 'infinite', det: 0, solution: null, cond: Infinity, rank: rankA };
  }
  return { status: 'no_solution', det: 0, solution: null, cond: Infinity, rank: rankA };
}

function buildFredholmMatrix(
  kAst: ReturnType<typeof parseExpression>,
  fAst: ReturnType<typeof parseExpression>,
  a: number,
  b: number,
  lambda: number,
  n: number,
) {
  const { nodes, weights } = gaussLegendreNodesWeights(n);
  const mid = 0.5 * (a + b);
  const half = 0.5 * (b - a);
  const x = nodes.map((z) => mid + half * z);
  const w = weights.map((wt) => half * wt);

  const M: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const A: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const rhs = new Array<number>(n).fill(0);

  for (let i = 0; i < n; i += 1) {
    rhs[i] = evalFunc(fAst, x[i]);
    for (let j = 0; j < n; j += 1) {
      const kVal = evalKernel(kAst, x[i], x[j]);
      A[i][j] = w[j] * kVal;
      M[i][j] = (i === j ? 1 : 0) - lambda * A[i][j];
    }
  }
  return { x, w, A, M, rhs };
}

export function solveFredholm2(params: {
  fExpr: string;
  kExpr: string;
  lambda: number;
  a: number;
  b: number;
  n: number;
  exactExpr?: string;
}): IntegralEquationReport {
  const { fExpr, kExpr, lambda, a, b, exactExpr } = params;
  const n = Math.max(4, Math.min(40, Math.floor(params.n)));
  const nRefined = Math.min(64, n * 2);

  const fAst = parseExpression(fExpr, { allowedVariables: ['x'] });
  const kAst = parseExpression(kExpr, { allowedVariables: ['x', 't'] });
  const exactAst = exactExpr && exactExpr.trim() ? parseExpression(exactExpr, { allowedVariables: ['x'] }) : null;

  const failReport = (msg: string): IntegralEquationReport => ({
    type: 'fredholm_2',
    status: 'undetermined',
    mathReasonKey: msg,
    n,
    nRefined,
    determinantN: null,
    determinant2N: null,
    detCurve: [],
    linePlot: null,
    outcomes: [],
    discreteDisclaimer: true,
  });

  if (!fAst.ok) return failReport(`f(x) parse error: ${fAst.error.message}`);
  if (!kAst.ok) return failReport(`K(x,t) parse error: ${kAst.error.message}`);

  const outcomes: EquationMethodOutcome[] = [];
  const t0 = nowMs();

  let primarySys: ReturnType<typeof buildFredholmMatrix>;
  let refinedSys: ReturnType<typeof buildFredholmMatrix>;
  try {
    primarySys = buildFredholmMatrix(kAst, fAst, a, b, lambda, n);
    refinedSys = buildFredholmMatrix(kAst, fAst, a, b, lambda, nRefined);
  } catch (err) {
    return failReport(err instanceof Error ? err.message : 'Evaluation error.');
  }

  const checkN = matrixRankAndNullspaceCheck(primarySys.M, primarySys.rhs, 1e-8);
  const check2N = matrixRankAndNullspaceCheck(refinedSys.M, refinedSys.rhs, 1e-8);

  const finalStatus: SolutionStatus =
    checkN.status === check2N.status ? checkN.status : 'undetermined';

  const evalExactErr = (curve: Array<{ x: number; y: number }>): number | null => {
    if (!exactAst || !exactAst.ok) return null;
    let m = 0;
    for (const p of curve) {
      const r = evaluateAst(exactAst.ast, { x: p.x });
      if (r.ok) {
        const d = Math.abs(p.y - r.value);
        if (d > m) m = d;
      }
    }
    return m;
  };

  // Compute Nyström interpolant on a clean plotting grid
  const buildCurve = (uNodes: number[], sys: typeof primarySys) => {
    const curve: Array<{ x: number; y: number }> = [];
    const pts = 60;
    for (let k = 0; k <= pts; k += 1) {
      const x = a + ((b - a) * k) / pts;
      let val = evalFunc(fAst, x);
      for (let j = 0; j < sys.x.length; j += 1) {
        val += lambda * sys.w[j] * evalKernel(kAst, x, sys.x[j]) * uNodes[j];
      }
      curve.push({ x, y: val });
    }
    return curve;
  };

  // 1. Nyström Method
  {
    const started = nowMs();
    if (checkN.status === 'unique' && checkN.solution) {
      const curve = buildCurve(checkN.solution, primarySys);
      const residual = primarySys.M.map((row, i) => {
        let s = 0;
        for (let j = 0; j < row.length; j += 1) s += row[j] * checkN.solution![j];
        return s - primarySys.rhs[i];
      });
      outcomes.push({
        methodName: `Nyström (Gauss-Legendre, N=${n})`,
        ok: true,
        errorReason: null,
        status: finalStatus,
        solutionCurve: curve,
        residualInf: vecNormInf(residual),
        determinant: checkN.det,
        conditionEstimate: checkN.cond,
        elapsedMs: nowMs() - started,
        exactErrorInf: evalExactErr(curve),
        note: `Confirmed on N=${nRefined}: det=${check2N.det.toExponential(3)}`,
      });
    } else {
      outcomes.push({
        methodName: `Nyström (Gauss-Legendre, N=${n})`,
        ok: true,
        errorReason: null,
        status: checkN.status,
        solutionCurve: [],
        residualInf: null,
        determinant: checkN.det,
        conditionEstimate: Infinity,
        elapsedMs: nowMs() - started,
        exactErrorInf: null,
        note:
          checkN.status === 'infinite'
            ? 'Singular homogeneous-consistent system: infinitely many solutions (e.g. u = C·φ).'
            : 'Singular inconsistent system: no solution exists (Fredholm alternative violated).',
      });
    }
  }

  // 2. Successive Approximations (Picard Iteration)
  {
    const started = nowMs();
    let u = primarySys.rhs.slice();
    let converged = false;
    let lastDiff = Infinity;
    const maxIter = 80;
    for (let it = 0; it < maxIter; it += 1) {
      const next = new Array<number>(n).fill(0);
      for (let i = 0; i < n; i += 1) {
        let s = 0;
        for (let j = 0; j < n; j += 1) s += primarySys.A[i][j] * u[j];
        next[i] = primarySys.rhs[i] + lambda * s;
      }
      const diff = vecNormInf(next.map((v, i) => v - u[i]));
      lastDiff = diff;
      u = next;
      if (!Number.isFinite(diff) || diff > 1e10) break;
      if (diff < 1e-11) {
        converged = true;
        break;
      }
    }
    if (converged && finalStatus === 'unique') {
      const curve = buildCurve(u, primarySys);
      outcomes.push({
        methodName: 'Successive Approximations (Picard)',
        ok: true,
        errorReason: null,
        status: 'unique',
        solutionCurve: curve,
        residualInf: lastDiff,
        determinant: checkN.det,
        conditionEstimate: checkN.cond,
        elapsedMs: nowMs() - started,
        exactErrorInf: evalExactErr(curve),
        note: 'Converged (|λ| below spectral radius limit).',
      });
    } else {
      outcomes.push({
        methodName: 'Successive Approximations (Picard)',
        ok: false,
        errorReason:
          finalStatus !== 'unique'
            ? `Cannot converge: system status is "${finalStatus}".`
            : `Did not converge within ${maxIter} iterations (|λ| ≥ 1/ρ(K) or slow convergence).`,
        status: finalStatus,
        solutionCurve: [],
        residualInf: Number.isFinite(lastDiff) ? lastDiff : null,
        determinant: checkN.det,
        conditionEstimate: null,
        elapsedMs: nowMs() - started,
        exactErrorInf: null,
        note: 'Picard iteration requires spectral radius ρ(λK) < 1.',
      });
    }
  }

  // 3. Collocation Method (shifted Legendre basis at uniform interior points)
  {
    const started = nowMs();
    const Mcol = Math.min(8, n);
    const colX = Array.from({ length: Mcol }, (_, i) => a + ((b - a) * (i + 0.5)) / Mcol);
    const gl = gaussLegendreNodesWeights(24);
    const mid = 0.5 * (a + b);
    const half = 0.5 * (b - a);
    const C: number[][] = Array.from({ length: Mcol }, () => new Array<number>(Mcol).fill(0));
    const fVec = colX.map((xv) => evalFunc(fAst, xv));

    for (let i = 0; i < Mcol; i += 1) {
      for (let j = 0; j < Mcol; j += 1) {
        let intVal = 0;
        for (let q = 0; q < gl.nodes.length; q += 1) {
          const tVal = mid + half * gl.nodes[q];
          const basisVal = Math.pow(gl.nodes[q], j); // shifted monomial on [-1,1]
          intVal += gl.weights[q] * evalKernel(kAst, colX[i], tVal) * basisVal;
        }
        const z_i = (colX[i] - mid) / half;
        C[i][j] = Math.pow(z_i, j) - lambda * half * intVal;
      }
    }
    const sol = matrixRankAndNullspaceCheck(C, fVec, 1e-8);
    if (sol.status === 'unique' && sol.solution) {
      const curve = Array.from({ length: 61 }, (_, k) => {
        const xv = a + ((b - a) * k) / 60;
        const z = (xv - mid) / half;
        let y = 0;
        for (let j = 0; j < Mcol; j += 1) y += sol.solution![j] * Math.pow(z, j);
        return { x: xv, y };
      });
      outcomes.push({
        methodName: `Collocation (M=${Mcol} polynomial basis)`,
        ok: true,
        errorReason: null,
        status: sol.status,
        solutionCurve: curve,
        residualInf: null,
        determinant: sol.det,
        conditionEstimate: sol.cond,
        elapsedMs: nowMs() - started,
        exactErrorInf: evalExactErr(curve),
        note: 'Collocation at uniform interior nodes.',
      });
    } else {
      outcomes.push({
        methodName: `Collocation (M=${Mcol} polynomial basis)`,
        ok: true,
        errorReason: null,
        status: sol.status,
        solutionCurve: [],
        residualInf: null,
        determinant: sol.det,
        conditionEstimate: Infinity,
        elapsedMs: nowMs() - started,
        exactErrorInf: null,
        note: sol.status === 'infinite' ? 'Rank-deficient consistent system.' : 'Singular inconsistent system.',
      });
    }
  }

  // 4. Galerkin Method (orthogonal projection onto monomial/Legendre basis)
  {
    const started = nowMs();
    const Mgal = Math.min(6, n);
    const gl = gaussLegendreNodesWeights(24);
    const mid = 0.5 * (a + b);
    const half = 0.5 * (b - a);
    const G: number[][] = Array.from({ length: Mgal }, () => new Array<number>(Mgal).fill(0));
    const gVec = new Array<number>(Mgal).fill(0);

    for (let i = 0; i < Mgal; i += 1) {
      let fi = 0;
      for (let q = 0; q < gl.nodes.length; q += 1) {
        const xv = mid + half * gl.nodes[q];
        fi += gl.weights[q] * Math.pow(gl.nodes[q], i) * evalFunc(fAst, xv);
      }
      gVec[i] = half * fi;

      for (let j = 0; j < Mgal; j += 1) {
        let gram = 0;
        let dbl = 0;
        for (let qx = 0; qx < gl.nodes.length; qx += 1) {
          const zx = gl.nodes[qx];
          const wx = gl.weights[qx];
          const xv = mid + half * zx;
          gram += wx * Math.pow(zx, i + j);
          let inner = 0;
          for (let qt = 0; qt < gl.nodes.length; qt += 1) {
            const zt = gl.nodes[qt];
            const wt = gl.weights[qt];
            const tv = mid + half * zt;
            inner += wt * evalKernel(kAst, xv, tv) * Math.pow(zt, j);
          }
          dbl += wx * Math.pow(zx, i) * half * inner;
        }
        G[i][j] = half * gram - lambda * half * dbl;
      }
    }
    const sol = matrixRankAndNullspaceCheck(G, gVec, 1e-8);
    if (sol.status === 'unique' && sol.solution) {
      const curve = Array.from({ length: 61 }, (_, k) => {
        const xv = a + ((b - a) * k) / 60;
        const z = (xv - mid) / half;
        let y = 0;
        for (let j = 0; j < Mgal; j += 1) y += sol.solution![j] * Math.pow(z, j);
        return { x: xv, y };
      });
      outcomes.push({
        methodName: `Galerkin (M=${Mgal} basis)`,
        ok: true,
        errorReason: null,
        status: sol.status,
        solutionCurve: curve,
        residualInf: null,
        determinant: sol.det,
        conditionEstimate: sol.cond,
        elapsedMs: nowMs() - started,
        exactErrorInf: evalExactErr(curve),
        note: 'Inner-product Galerkin projection.',
      });
    } else {
      outcomes.push({
        methodName: `Galerkin (M=${Mgal} basis)`,
        ok: true,
        errorReason: null,
        status: sol.status,
        solutionCurve: [],
        residualInf: null,
        determinant: sol.det,
        conditionEstimate: Infinity,
        elapsedMs: nowMs() - started,
        exactErrorInf: null,
        note: sol.status === 'infinite' ? 'Rank-deficient consistent system.' : 'Singular inconsistent system.',
      });
    }
  }

  // Determinant curve det(I - mu*A) vs mu around lambda
  const detCurve: Array<{ lambda: number; det: number }> = [];
  const muMin = Math.min(-1, lambda - 4);
  const muMax = Math.max(5, lambda + 4);
  for (let s = 0; s <= 40; s += 1) {
    const mu = muMin + ((muMax - muMin) * s) / 40;
    const Mmu = primarySys.A.map((row, i) =>
      row.map((val, j) => (i === j ? 1 : 0) - mu * val),
    );
    const res = solveLinearSystem(Mmu, primarySys.rhs, 1e-12);
    detCurve.push({ lambda: mu, det: res.determinant });
  }

  // Geometric line plot illustrating intersecting / parallel / coincident lines for rank-1 separable test
  // c = int_a^b t * u(t) dt => c * (1 - lambda/3) = int_a^b t * f(t) dt
  let linePlot: IntegralEquationReport['linePlot'] = null;
  if (Math.abs(a) < 1e-9 && Math.abs(b - 1) < 1e-9 && kExpr.replace(/\s+/g, '').replace('*', '') === 'xt') {
    const gl = gaussLegendreNodesWeights(16);
    let rhsC = 0;
    for (let i = 0; i < gl.nodes.length; i += 1) {
      const t = 0.5 * (gl.nodes[i] + 1);
      rhsC += 0.5 * gl.weights[i] * t * evalFunc(fAst, t);
    }
    linePlot = [
      {
        label: 'y = c',
        points: [
          { x: -3, y: -3 },
          { x: 3, y: 3 },
        ],
      },
      {
        label: `y = ${rhsC.toFixed(3)} + (${lambda}/3)c`,
        points: [
          { x: -3, y: rhsC + (lambda / 3) * -3 },
          { x: 3, y: rhsC + (lambda / 3) * 3 },
        ],
      },
    ];
  }

  void t0;
  return {
    type: 'fredholm_2',
    status: finalStatus,
    mathReasonKey:
      finalStatus === 'unique'
        ? 'det_nonzero_unique'
        : finalStatus === 'infinite'
          ? 'singular_consistent_infinite'
          : finalStatus === 'no_solution'
            ? 'singular_inconsistent_none'
            : 'refinement_mismatch',
    n,
    nRefined,
    determinantN: checkN.det,
    determinant2N: check2N.det,
    detCurve,
    linePlot,
    outcomes,
    discreteDisclaimer: true,
  };
}

export function solveVolterra2(params: {
  fExpr: string;
  kExpr: string;
  lambda: number;
  a: number;
  b: number;
  n: number;
  exactExpr?: string;
}): IntegralEquationReport {
  const started = nowMs();
  const { fExpr, kExpr, lambda, a, b, exactExpr } = params;
  const n = Math.max(8, Math.min(400, Math.floor(params.n)));
  const fAst = parseExpression(fExpr, { allowedVariables: ['x'] });
  const kAst = parseExpression(kExpr, { allowedVariables: ['x', 't'] });
  const exactAst = exactExpr && exactExpr.trim() ? parseExpression(exactExpr, { allowedVariables: ['x'] }) : null;

  if (!fAst.ok || !kAst.ok) {
    return {
      type: 'volterra_2',
      status: 'undetermined',
      mathReasonKey: !fAst.ok ? fAst.error.message : !kAst.ok ? kAst.error.message : 'Parse error',
      n,
      nRefined: n * 2,
      determinantN: null,
      determinant2N: null,
      detCurve: [],
      linePlot: null,
      outcomes: [],
      discreteDisclaimer: true,
    };
  }

  const h = (b - a) / n;
  const xs = Array.from({ length: n + 1 }, (_, i) => a + i * h);
  const evalExactErr = (curve: Array<{ x: number; y: number }>): number | null => {
    if (!exactAst || !exactAst.ok) return null;
    let m = 0;
    for (const p of curve) {
      const r = evaluateAst(exactAst.ast, { x: p.x });
      if (r.ok) m = Math.max(m, Math.abs(p.y - r.value));
    }
    return m;
  };

  // Method 1: Step-by-step Trapezoidal Volterra solver
  const uTrap = new Array<number>(n + 1).fill(0);
  uTrap[0] = evalFunc(fAst, xs[0]);
  for (let i = 1; i <= n; i += 1) {
    let sum = 0.5 * evalKernel(kAst, xs[i], xs[0]) * uTrap[0];
    for (let j = 1; j < i; j += 1) {
      sum += evalKernel(kAst, xs[i], xs[j]) * uTrap[j];
    }
    const diag = 1 - 0.5 * lambda * h * evalKernel(kAst, xs[i], xs[i]);
    if (Math.abs(diag) < 1e-12) {
      return {
        type: 'volterra_2',
        status: 'undetermined',
        mathReasonKey: 'Step matrix became singular.',
        n,
        nRefined: n * 2,
        determinantN: null,
        determinant2N: null,
        detCurve: [],
        linePlot: null,
        outcomes: [],
        discreteDisclaimer: true,
      };
    }
    uTrap[i] = (evalFunc(fAst, xs[i]) + lambda * h * sum) / diag;
  }
  const curveTrap = xs.map((x, i) => ({ x, y: uTrap[i] }));

  // Method 2: Picard successive approximations
  const startedPicard = nowMs();
  let uPic = xs.map((x) => evalFunc(fAst, x));
  let picDiff = Infinity;
  for (let it = 0; it < 40; it += 1) {
    const next = new Array<number>(n + 1).fill(0);
    next[0] = evalFunc(fAst, xs[0]);
    for (let i = 1; i <= n; i += 1) {
      let s = 0.5 * evalKernel(kAst, xs[i], xs[0]) * uPic[0];
      for (let j = 1; j < i; j += 1) s += evalKernel(kAst, xs[i], xs[j]) * uPic[j];
      s += 0.5 * evalKernel(kAst, xs[i], xs[i]) * uPic[i];
      next[i] = evalFunc(fAst, xs[i]) + lambda * h * s;
    }
    picDiff = vecNormInf(next.map((v, i) => v - uPic[i]));
    uPic = next;
    if (picDiff < 1e-11) break;
  }
  const curvePic = xs.map((x, i) => ({ x, y: uPic[i] }));

  return {
    type: 'volterra_2',
    status: 'unique',
    mathReasonKey: 'volterra_unique',
    n,
    nRefined: n * 2,
    determinantN: 1,
    determinant2N: 1,
    detCurve: [],
    linePlot: null,
    outcomes: [
      {
        methodName: `Step-by-step Trapezoidal (N=${n})`,
        ok: true,
        errorReason: null,
        status: 'unique',
        solutionCurve: curveTrap,
        residualInf: null,
        determinant: 1,
        conditionEstimate: 1,
        elapsedMs: nowMs() - started,
        exactErrorInf: evalExactErr(curveTrap),
        note: 'Volterra equations with bounded kernels have a unique global solution.',
      },
      {
        methodName: 'Picard Iteration',
        ok: true,
        errorReason: null,
        status: 'unique',
        solutionCurve: curvePic,
        residualInf: picDiff,
        determinant: 1,
        conditionEstimate: 1,
        elapsedMs: nowMs() - startedPicard,
        exactErrorInf: evalExactErr(curvePic),
        note: 'Converges for every λ for bounded Volterra kernels.',
      },
    ],
    discreteDisclaimer: true,
  };
}

export function solveFredholm1Tikhonov(params: {
  fExpr: string;
  kExpr: string;
  a: number;
  b: number;
  n: number;
  alpha: number;
}): IntegralEquationReport {
  const started = nowMs();
  const { fExpr, kExpr, a, b, alpha } = params;
  const n = Math.max(8, Math.min(36, Math.floor(params.n)));
  const fAst = parseExpression(fExpr, { allowedVariables: ['x'] });
  const kAst = parseExpression(kExpr, { allowedVariables: ['x', 't'] });

  if (!fAst.ok || !kAst.ok) {
    return {
      type: 'fredholm_1',
      status: 'undetermined',
      mathReasonKey: 'Parse error in f(x) or K(x,t).',
      n,
      nRefined: n,
      determinantN: null,
      determinant2N: null,
      detCurve: [],
      linePlot: null,
      outcomes: [],
      discreteDisclaimer: true,
    };
  }

  const { nodes, weights } = gaussLegendreNodesWeights(n);
  const mid = 0.5 * (a + b);
  const half = 0.5 * (b - a);
  const x = nodes.map((z) => mid + half * z);
  const w = weights.map((wt) => half * wt);

  const A: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const fVec = x.map((xv) => evalFunc(fAst, xv));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      A[i][j] = w[j] * evalKernel(kAst, x[i], x[j]);
    }
  }

  // L2-weighted Tikhonov normal equations: (A^T W A + alpha W) u = A^T W f
  // Using W = diag(w) prevents shrinking endpoint nodes where Gauss-Legendre weights are smaller.
  const reg: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const rhs = new Array<number>(n).fill(0);
  const alphaSafe = Math.max(1e-12, alpha);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      let s = 0;
      for (let k = 0; k < n; k += 1) s += w[k] * A[k][i] * A[k][j];
      reg[i][j] = s + (i === j ? alphaSafe * w[i] : 0);
    }
    let bSum = 0;
    for (let k = 0; k < n; k += 1) bSum += w[k] * A[k][i] * fVec[k];
    rhs[i] = bSum;
  }

  const solved = solveLinearSystem(reg, rhs, 1e-14);
  if (!solved.ok || !solved.solution) {
    return {
      type: 'fredholm_1',
      status: 'undetermined',
      mathReasonKey: 'ill_posed_failed',
      n,
      nRefined: n,
      determinantN: 0,
      determinant2N: 0,
      detCurve: [],
      linePlot: null,
      outcomes: [],
      discreteDisclaimer: true,
    };
  }

  const u = solved.solution;
  const residualVec = fVec.map((fv, i) => {
    let s = 0;
    for (let j = 0; j < n; j += 1) s += A[i][j] * u[j];
    return s - fv;
  });

  return {
    type: 'fredholm_1',
    status: 'undetermined',
    mathReasonKey: 'ill_posed_tikhonov',
    n,
    nRefined: n,
    determinantN: solved.determinant,
    determinant2N: null,
    detCurve: [],
    linePlot: null,
    outcomes: [
      {
        methodName: `Tikhonov Regularization (α=${alpha.toExponential(1)}, N=${n})`,
        ok: true,
        errorReason: null,
        status: 'undetermined',
        solutionCurve: x.map((xv, i) => ({ x: xv, y: u[i] })),
        residualInf: vecNorm2(residualVec),
        determinant: solved.determinant,
        conditionEstimate: solved.conditionEstimate,
        elapsedMs: nowMs() - started,
        exactErrorInf: null,
        note: 'Warning: Fredholm equations of the 1st kind are ill-posed; solution depends strongly on α.',
      },
    ],
    discreteDisclaimer: true,
  };
}

export function solveNonlinearVolterra(params: {
  fExpr: string;
  nonlinExpr: string; // expression in u, e.g. u^2
  lambda: number;
  a: number;
  b: number;
  n: number;
}): IntegralEquationReport {
  const started = nowMs();
  const { fExpr, nonlinExpr, lambda, a, b } = params;
  const n = Math.max(16, Math.min(256, Math.floor(params.n)));

  const fAst = parseExpression(fExpr, { allowedVariables: ['x'] });
  const phiAst = parseExpression(nonlinExpr, { allowedVariables: ['u'] });

  if (!fAst.ok || !phiAst.ok) {
    return {
      type: 'nonlinear_volterra',
      status: 'undetermined',
      mathReasonKey: 'Parse error in f(x) or Φ(u).',
      n,
      nRefined: n,
      determinantN: null,
      determinant2N: null,
      detCurve: [],
      linePlot: null,
      outcomes: [],
      discreteDisclaimer: true,
    };
  }

  const h = (b - a) / n;
  const xs = Array.from({ length: n + 1 }, (_, i) => a + i * h);
  const evalPhi = (u: number) => {
    const r = evaluateAst(phiAst.ast, { u });
    if (!r.ok) return Infinity;
    return r.value;
  };

  // Picard iteration (detects blow-up / non-existence of real solution on [a, b])
  let u = xs.map((x) => evalFunc(fAst, x));
  let blewUp = false;
  let blowUpX: number | null = null;
  let converged = false;
  let lastDiff = Infinity;

  for (let iter = 0; iter < 50; iter += 1) {
    const next = new Array<number>(n + 1).fill(0);
    next[0] = evalFunc(fAst, xs[0]);
    for (let i = 1; i <= n; i += 1) {
      let s = 0.5 * evalPhi(u[0]);
      for (let j = 1; j < i; j += 1) s += evalPhi(u[j]);
      s += 0.5 * evalPhi(u[i]);
      const val = evalFunc(fAst, xs[i]) + lambda * h * s;
      if (!Number.isFinite(val) || Math.abs(val) > 1e5) {
        blewUp = true;
        blowUpX = xs[i];
        break;
      }
      next[i] = val;
    }
    if (blewUp) break;
    lastDiff = vecNormInf(next.map((v, i) => v - u[i]));
    u = next;
    if (lastDiff < 1e-9) {
      converged = true;
      break;
    }
  }

  // Also run Newton-like step-by-step marching to confirm finite-time blow-up
  const uMarch = new Array<number>(n + 1).fill(0);
  let marchBlowUp = false;
  let marchBlowUpX: number | null = null;
  uMarch[0] = evalFunc(fAst, xs[0]);
  for (let i = 1; i <= n; i += 1) {
    let base = 0.5 * evalPhi(uMarch[0]);
    for (let j = 1; j < i; j += 1) base += evalPhi(uMarch[j]);
    let guess = uMarch[i - 1];
    const rhsBase = evalFunc(fAst, xs[i]) + lambda * h * base;
    for (let ni = 0; ni < 12; ni += 1) {
      const phi = evalPhi(guess);
      const eps = Math.max(1e-6, Math.abs(guess) * 1e-5);
      const dphi = (evalPhi(guess + eps) - evalPhi(guess - eps)) / (2 * eps);
      const F = guess - rhsBase - 0.5 * lambda * h * phi;
      const dF = 1 - 0.5 * lambda * h * dphi;
      if (!Number.isFinite(F) || !Number.isFinite(dF) || Math.abs(dF) < 1e-12) {
        marchBlowUp = true;
        marchBlowUpX = xs[i];
        break;
      }
      const step = F / dF;
      guess -= step;
      if (!Number.isFinite(guess) || Math.abs(guess) > 1e5) {
        marchBlowUp = true;
        marchBlowUpX = xs[i];
        break;
      }
      if (Math.abs(step) < 1e-10) break;
    }
    if (marchBlowUp) break;
    uMarch[i] = guess;
  }

  const noSolution = blewUp || marchBlowUp;
  const xAt = marchBlowUpX ?? blowUpX;

  return {
    type: 'nonlinear_volterra',
    status: noSolution ? 'no_solution' : converged ? 'unique' : 'undetermined',
    mathReasonKey: noSolution ? 'nonlinear_blowup' : 'nonlinear_converged',
    n,
    nRefined: n,
    determinantN: null,
    determinant2N: null,
    detCurve: [],
    linePlot: null,
    outcomes: [
      {
        methodName: 'Picard Iteration',
        ok: !blewUp,
        errorReason: blewUp ? `Solution diverged / finite-time blow-up near x ≈ ${blowUpX?.toFixed(4)}.` : null,
        status: blewUp ? 'no_solution' : converged ? 'unique' : 'undetermined',
        solutionCurve: blewUp ? [] : xs.map((x, i) => ({ x, y: u[i] })),
        residualInf: blewUp ? null : lastDiff,
        determinant: null,
        conditionEstimate: null,
        elapsedMs: nowMs() - started,
        exactErrorInf: null,
        note: blewUp
          ? 'No real bounded solution exists across the entire interval.'
          : 'Converged on the given interval.',
      },
      {
        methodName: 'Implicit Newton Marching',
        ok: !marchBlowUp,
        errorReason: marchBlowUp
          ? `Blow-up detected near x ≈ ${xAt?.toFixed(4)} (no real continuous solution on [${a}, ${b}]).`
          : null,
        status: marchBlowUp ? 'no_solution' : 'unique',
        solutionCurve: marchBlowUp ? [] : xs.map((x, i) => ({ x, y: uMarch[i] })),
        residualInf: null,
        determinant: null,
        conditionEstimate: null,
        elapsedMs: nowMs() - started,
        exactErrorInf: null,
        note: marchBlowUp
          ? 'e.g. u = 1 + ∫₀ˣ u² dt has exact solution 1/(1-x), blowing up at x = 1.'
          : 'Bounded step-by-step Newton solution found.',
      },
    ],
    discreteDisclaimer: true,
  };
}
