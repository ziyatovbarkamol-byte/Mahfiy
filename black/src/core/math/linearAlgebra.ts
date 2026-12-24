// Shared linear algebra utilities (Gaussian elimination with partial pivoting,
// determinant, infinity-norm condition estimate, residual, matrix-vector ops).

export interface LinearSolveResult {
  ok: boolean;
  solution: number[] | null;
  determinant: number;
  residualInf: number;
  conditionEstimate: number;
  rank: number;
  singular: boolean;
  pivotRatio: number;
}

export function matVec(A: number[][], x: number[]): number[] {
  const n = A.length;
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    const row = A[i];
    for (let j = 0; j < row.length; j += 1) {
      sum += row[j] * x[j];
    }
    out[i] = sum;
  }
  return out;
}

export function vecNormInf(v: number[]): number {
  let m = 0;
  for (let i = 0; i < v.length; i += 1) {
    const a = Math.abs(v[i]);
    if (a > m) m = a;
  }
  return m;
}

export function vecNorm2(v: number[]): number {
  let sum = 0;
  for (let i = 0; i < v.length; i += 1) {
    sum += v[i] * v[i];
  }
  return Math.sqrt(sum);
}

export function matNormInf(A: number[][]): number {
  let m = 0;
  for (let i = 0; i < A.length; i += 1) {
    let rowSum = 0;
    for (let j = 0; j < A[i].length; j += 1) {
      rowSum += Math.abs(A[i][j]);
    }
    if (rowSum > m) m = rowSum;
  }
  return m;
}

export function solveLinearSystem(
  Ainput: number[][],
  bInput: number[],
  singularTol = 1e-10,
): LinearSolveResult {
  const n = Ainput.length;
  if (n === 0 || bInput.length !== n) {
    return {
      ok: false,
      solution: null,
      determinant: 0,
      residualInf: Infinity,
      conditionEstimate: Infinity,
      rank: 0,
      singular: true,
      pivotRatio: 0,
    };
  }

  const A = Ainput.map((row) => row.slice());
  const b = bInput.slice();
  let det = 1;
  let maxPivot = 0;
  let minPivot = Infinity;
  let rank = 0;

  for (let k = 0; k < n; k += 1) {
    // Partial pivoting
    let pivotRow = k;
    let pivotAbs = Math.abs(A[k][k]);
    for (let i = k + 1; i < n; i += 1) {
      const cand = Math.abs(A[i][k]);
      if (cand > pivotAbs) {
        pivotAbs = cand;
        pivotRow = i;
      }
    }

    if (pivotRow !== k) {
      const tmpRow = A[k];
      A[k] = A[pivotRow];
      A[pivotRow] = tmpRow;
      const tmpB = b[k];
      b[k] = b[pivotRow];
      b[pivotRow] = tmpB;
      det = -det;
    }

    if (pivotAbs > maxPivot) maxPivot = pivotAbs;
    if (pivotAbs < minPivot) minPivot = pivotAbs;

    const scale = Math.max(1, maxPivot);
    if (pivotAbs <= singularTol * scale) {
      det = 0;
      continue;
    }

    rank += 1;
    det *= A[k][k];

    for (let i = k + 1; i < n; i += 1) {
      const factor = A[i][k] / A[k][k];
      A[i][k] = 0;
      for (let j = k + 1; j < n; j += 1) {
        A[i][j] -= factor * A[k][j];
      }
      b[i] -= factor * b[k];
    }
  }

  const pivotRatio = maxPivot > 0 ? minPivot / maxPivot : 0;
  const isSingular = rank < n || !Number.isFinite(det);

  if (isSingular) {
    return {
      ok: false,
      solution: null,
      determinant: 0,
      residualInf: Infinity,
      conditionEstimate: Infinity,
      rank,
      singular: true,
      pivotRatio,
    };
  }

  // Back substitution
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = b[i];
    for (let j = i + 1; j < n; j += 1) {
      sum -= A[i][j] * x[j];
    }
    x[i] = sum / A[i][i];
  }

  // Residual ||A*x - b||_inf
  const Ax = matVec(Ainput, x);
  const diff = Ax.map((val, i) => val - bInput[i]);
  const residualInf = vecNormInf(diff);

  // Condition number estimate via pivot ratio (cheap, exact inverse only for small n <= 36)
  let cond = maxPivot > 0 && minPivot > 0 ? maxPivot / minPivot : Infinity;
  if (n <= 36) {
    const invNorm = estimateInverseNormInf(Ainput);
    if (Number.isFinite(invNorm)) {
      cond = matNormInf(Ainput) * invNorm;
    }
  }

  return {
    ok: true,
    solution: x,
    determinant: det,
    residualInf,
    conditionEstimate: cond,
    rank,
    singular: false,
    pivotRatio,
  };
}

function estimateInverseNormInf(Ainput: number[][]): number {
  const n = Ainput.length;
  const aug = Ainput.map((row, i) => {
    const id = new Array<number>(n).fill(0);
    id[i] = 1;
    return [...row, ...id];
  });

  for (let k = 0; k < n; k += 1) {
    let pivotRow = k;
    let pivotAbs = Math.abs(aug[k][k]);
    for (let i = k + 1; i < n; i += 1) {
      const cand = Math.abs(aug[i][k]);
      if (cand > pivotAbs) {
        pivotAbs = cand;
        pivotRow = i;
      }
    }
    if (pivotAbs < 1e-14) return Infinity;
    if (pivotRow !== k) {
      const tmp = aug[k];
      aug[k] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const diag = aug[k][k];
    for (let j = k; j < 2 * n; j += 1) {
      aug[k][j] /= diag;
    }
    for (let i = 0; i < n; i += 1) {
      if (i === k) continue;
      const factor = aug[i][k];
      for (let j = k; j < 2 * n; j += 1) {
        aug[i][j] -= factor * aug[k][j];
      }
    }
  }

  let maxRowSum = 0;
  for (let i = 0; i < n; i += 1) {
    let rowSum = 0;
    for (let j = n; j < 2 * n; j += 1) {
      rowSum += Math.abs(aug[i][j]);
    }
    if (rowSum > maxRowSum) maxRowSum = rowSum;
  }
  return maxRowSum;
}

export function factorial(n: number): number {
  if (n <= 1) return 1;
  let r = 1;
  for (let i = 2; i <= n; i += 1) {
    r *= i;
  }
  return r;
}

/**
 * Compute Gauss-Legendre nodes and weights on [-1, 1] via Newton-Raphson.
 */
export function gaussLegendreNodesWeights(order: number): { nodes: number[]; weights: number[] } {
  const n = Math.max(1, Math.floor(order));
  const nodes = new Array<number>(n);
  const weights = new Array<number>(n);
  const m = Math.floor((n + 1) / 2);

  for (let i = 0; i < m; i += 1) {
    // Initial guess (Tricomi approximation)
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
    let pp = 0;
    for (let iter = 0; iter < 50; iter += 1) {
      let p1 = 1.0;
      let p2 = 0.0;
      for (let j = 1; j <= n; j += 1) {
        const p3 = p2;
        p2 = p1;
        p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j;
      }
      pp = (n * (z * p1 - p2)) / (z * z - 1);
      const zNext = z - p1 / pp;
      if (Math.abs(zNext - z) < 1e-15) {
        z = zNext;
        break;
      }
      z = zNext;
    }
    nodes[i] = -z;
    nodes[n - 1 - i] = z;
    const w = 2.0 / ((1.0 - z * z) * pp * pp);
    weights[i] = w;
    weights[n - 1 - i] = w;
  }

  return { nodes, weights };
}

/**
 * Compute Gauss-Chebyshev (first kind) nodes & weights on [-1, 1] for weight 1/sqrt(1-x^2).
 */
export function gaussChebyshevNodesWeights(order: number): { nodes: number[]; weights: number[] } {
  const n = Math.max(1, Math.floor(order));
  const nodes = new Array<number>(n);
  const weights = new Array<number>(n);
  const w = Math.PI / n;
  for (let k = 0; k < n; k += 1) {
    nodes[k] = Math.cos(((2 * k + 1) * Math.PI) / (2 * n));
    weights[k] = w;
  }
  return { nodes, weights };
}

/**
 * Compute Gauss-Hermite nodes & weights on (-inf, inf) for weight exp(-x^2).
 */
export function gaussHermiteNodesWeights(order: number): { nodes: number[]; weights: number[] } {
  const n = Math.max(1, Math.floor(order));
  const nodes = new Array<number>(n);
  const weights = new Array<number>(n);
  const m = Math.floor((n + 1) / 2);
  const pim4 = Math.pow(Math.PI, -0.25);
  let z = 0;

  for (let i = 0; i < m; i += 1) {
    if (i === 0) {
      z = Math.sqrt(2 * n + 1) - 1.85575 * Math.pow(2 * n + 1, -1 / 6);
    } else if (i === 1) {
      z -= (1.14 * Math.pow(n, 0.426)) / z;
    } else if (i === 2) {
      z = 1.86 * z - 0.86 * nodes[0];
    } else if (i === 3) {
      z = 1.91 * z - 0.91 * nodes[1];
    } else {
      z = 2.0 * z - nodes[i - 2];
    }

    let pp = 0;
    for (let iter = 0; iter < 50; iter += 1) {
      let p1 = pim4;
      let p2 = 0;
      for (let j = 1; j <= n; j += 1) {
        const p3 = p2;
        p2 = p1;
        p1 = z * Math.sqrt(2 / j) * p2 - Math.sqrt((j - 1) / j) * p3;
      }
      pp = Math.sqrt(2 * n) * p2;
      const z1 = z;
      z = z1 - p1 / pp;
      if (Math.abs(z - z1) < 1e-14) break;
    }
    nodes[i] = z;
    nodes[n - 1 - i] = -z;
    const w = 2 / (pp * pp);
    weights[i] = w;
    weights[n - 1 - i] = w;
  }

  return { nodes, weights };
}

/**
 * Compute Gauss-Laguerre nodes & weights on [0, inf) for weight exp(-x).
 */
export function gaussLaguerreNodesWeights(order: number): { nodes: number[]; weights: number[] } {
  const n = Math.max(1, Math.floor(order));
  const nodes = new Array<number>(n);
  const weights = new Array<number>(n);
  let z = 0;

  for (let i = 0; i < n; i += 1) {
    if (i === 0) {
      z = 3 / (1 + 2.4 * n);
    } else if (i === 1) {
      z += 15 / (1 + 2.5 * n);
    } else {
      const ai = i - 1;
      z += ((1 + 2.55 * ai) / (1.9 * ai)) * (z - nodes[i - 2]);
    }

    let pp = 0;
    let p2 = 0;
    for (let iter = 0; iter < 50; iter += 1) {
      let p1 = 1;
      p2 = 0;
      for (let j = 1; j <= n; j += 1) {
        const p3 = p2;
        p2 = p1;
        p1 = ((2 * j - 1 - z) * p2 - (j - 1) * p3) / j;
      }
      pp = (n * (p1 - p2)) / z;
      const z1 = z;
      z = z1 - p1 / pp;
      if (Math.abs(z - z1) < 1e-14) break;
    }
    nodes[i] = z;
    weights[i] = -1 / (pp * n * p2);
  }

  return { nodes, weights };
}
