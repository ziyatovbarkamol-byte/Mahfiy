import { evaluateAst, evaluateBound, parseExpression, type AstNode } from '../parser/index.ts';

export const APP_VERSION = '0.1.0-stage1';

export type VerificationStatus = 'verified' | 'warning' | 'unverified' | 'failed';

export interface PlotPoint {
  x: number;
  y: number;
}

export interface IntegralComputationInput {
  expression: string;
  variable?: string;
  lowerBoundRaw: string;
  upperBoundRaw: string;
  n: number;
  exactValue?: number | null;
  exactLabel?: string | null;
}

export interface IntegralIssue {
  code:
    | 'INVALID_EXPRESSION'
    | 'INVALID_BOUND'
    | 'INVALID_N'
    | 'SINGULARITY_DETECTED'
    | 'DOMAIN_ERROR'
    | 'EVAL_TIMEOUT';
  message: string;
  atX?: number;
}

export interface IntegralSuccess {
  ok: true;
  expressionRaw: string;
  expressionLatex: string;
  astNodeCount: number;
  astDepth: number;
  variable: string;
  lowerBoundRaw: string;
  upperBoundRaw: string;
  lowerBound: number;
  upperBound: number;
  reversedBounds: boolean;
  methodCode: 'composite_trapezoidal';
  parameters: {
    n: number;
    stepSize: number;
    evaluationPoints: number;
  };
  resultValue: number;
  theoreticalBound: number | null;
  estimatedM2: number | null;
  theoreticalNoteKey: 'estimated_m2' | 'unavailable_non_smooth' | 'zero_interval';
  referenceMethod: 'composite_gauss_legendre_16x64';
  referenceValue: number | null;
  exactValue: number | null;
  exactLabel: string | null;
  empiricalError: number | null;
  empiricalSource: 'exact' | 'independent_reference' | null;
  relativeError: number | null;
  relativeWarning: boolean;
  verificationStatus: VerificationStatus;
  elapsedMs: number;
  samplePoints: PlotPoint[];
  trapezoidNodes: PlotPoint[];
  nodesTruncated: boolean;
  appVersion: string;
}

export interface IntegralFailure {
  ok: false;
  issue: IntegralIssue;
  expressionLatex?: string;
}

export type IntegralResult = IntegralSuccess | IntegralFailure;

// Standard 16-point Gauss-Legendre nodes and weights on [-1, 1] (symmetric pairs)
// Used strictly as an INDEPENDENT verification method (never verifies Trapezoidal with itself).
const GL16_HALF: ReadonlyArray<readonly [number, number]> = [
  [0.09501250983763744, 0.1894506104550685],
  [0.2816035507792589, 0.18260341504492358],
  [0.45801677765722737, 0.16915651939500254],
  [0.6178762444026438, 0.14959598881657673],
  [0.755404408355003, 0.12462897125553388],
  [0.8656312023878318, 0.09515851168249279],
  [0.9445750230732326, 0.062253523938647894],
  [0.9894009349916499, 0.027152459411754096],
];

const MAX_EXEC_TIME_MS = 500;
const SINGULARITY_CHECK_POINTS = 1024;
const MAX_PLOT_SAMPLES = 240;
const MAX_DRAWN_TRAPEZOIDS = 48;

function makeEvalFn(ast: AstNode, variable: string) {
  return (x: number) => evaluateAst(ast, { [variable]: x });
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function compositeGaussLegendre16(
  evalAt: (x: number) => ReturnType<typeof evaluateAst>,
  a: number,
  b: number,
  panels: number,
): { ok: true; value: number } | { ok: false; message: string; atX: number } {
  const panelWidth = (b - a) / panels;
  let total = 0;

  for (let p = 0; p < panels; p += 1) {
    const x0 = a + p * panelWidth;
    const x1 = x0 + panelWidth;
    const mid = 0.5 * (x0 + x1);
    const half = 0.5 * (x1 - x0);
    let sum = 0;

    for (let k = 0; k < GL16_HALF.length; k += 1) {
      const [node, weight] = GL16_HALF[k];
      const xp = mid + half * node;
      const xm = mid - half * node;

      const rp = evalAt(xp);
      if (!rp.ok) {
        return { ok: false, message: rp.message, atX: xp };
      }
      const rm = evalAt(xm);
      if (!rm.ok) {
        return { ok: false, message: rm.message, atX: xm };
      }
      sum += weight * (rp.value + rm.value);
    }
    total += half * sum;
  }

  return { ok: true, value: total };
}

function estimateMaxSecondDerivative(
  evalAt: (x: number) => ReturnType<typeof evaluateAst>,
  a: number,
  b: number,
): number | null {
  const len = b - a;
  if (len <= 0) return 0;

  const samples = 200;
  const eps = Math.max(len * 1e-4, 1e-6);
  let maxD2 = 0;
  let validCount = 0;

  for (let i = 1; i < samples; i += 1) {
    const x = a + (len * i) / samples;
    if (x - eps < a || x + eps > b) continue;

    const rLeft = evalAt(x - eps);
    const rMid = evalAt(x);
    const rRight = evalAt(x + eps);
    if (!rLeft.ok || !rMid.ok || !rRight.ok) {
      return null;
    }

    const d2 = Math.abs((rRight.value - 2 * rMid.value + rLeft.value) / (eps * eps));
    if (!Number.isFinite(d2)) {
      return null;
    }
    if (d2 > maxD2) {
      maxD2 = d2;
    }
    validCount += 1;
  }

  return validCount > 0 ? maxD2 : null;
}

export function computeTrapezoidalIntegral(input: IntegralComputationInput): IntegralResult {
  const startedAt = nowMs();
  const variable = (input.variable ?? 'x').trim() || 'x';

  // 1. Validate N
  const n = Math.floor(input.n);
  if (!Number.isFinite(input.n) || !Number.isInteger(input.n) || n < 1 || n > 10000) {
    return {
      ok: false,
      issue: {
        code: 'INVALID_N',
        message: 'Subinterval count N must be an integer between 1 and 10,000.',
      },
    };
  }

  // 2. Parse integrand via strict allow-list AST parser
  const parsed = parseExpression(input.expression, { allowedVariables: [variable] });
  if (!parsed.ok) {
    return {
      ok: false,
      issue: {
        code: 'INVALID_EXPRESSION',
        message: parsed.error.message,
      },
    };
  }

  // 3. Parse integration bounds via safe constant AST evaluator
  const lowerRes = evaluateBound(input.lowerBoundRaw);
  if (!lowerRes.ok) {
    return {
      ok: false,
      expressionLatex: parsed.latex,
      issue: {
        code: 'INVALID_BOUND',
        message: `Lower bound error: ${lowerRes.message}`,
      },
    };
  }
  const upperRes = evaluateBound(input.upperBoundRaw);
  if (!upperRes.ok) {
    return {
      ok: false,
      expressionLatex: parsed.latex,
      issue: {
        code: 'INVALID_BOUND',
        message: `Upper bound error: ${upperRes.message}`,
      },
    };
  }

  const evalAt = makeEvalFn(parsed.ast, variable);
  const rawA = lowerRes.value;
  const rawB = upperRes.value;

  // Handle degenerate zero-width interval [a, a]
  if (Math.abs(rawB - rawA) === 0) {
    const pointCheck = evalAt(rawA);
    if (!pointCheck.ok) {
      return {
        ok: false,
        expressionLatex: parsed.latex,
        issue: {
          code: pointCheck.code === 'DOMAIN_ERROR' ? 'DOMAIN_ERROR' : 'SINGULARITY_DETECTED',
          message: pointCheck.message,
          atX: rawA,
        },
      };
    }
    return {
      ok: true,
      expressionRaw: input.expression.trim(),
      expressionLatex: parsed.latex,
      astNodeCount: parsed.nodeCount,
      astDepth: parsed.depth,
      variable,
      lowerBoundRaw: input.lowerBoundRaw.trim(),
      upperBoundRaw: input.upperBoundRaw.trim(),
      lowerBound: rawA,
      upperBound: rawB,
      reversedBounds: false,
      methodCode: 'composite_trapezoidal',
      parameters: { n, stepSize: 0, evaluationPoints: 1 },
      resultValue: 0,
      theoreticalBound: 0,
      estimatedM2: 0,
      theoreticalNoteKey: 'zero_interval',
      referenceMethod: 'composite_gauss_legendre_16x64',
      referenceValue: 0,
      exactValue: input.exactValue ?? 0,
      exactLabel: input.exactLabel ?? null,
      empiricalError: 0,
      empiricalSource: 'exact',
      relativeError: null,
      relativeWarning: true,
      verificationStatus: 'verified',
      elapsedMs: nowMs() - startedAt,
      samplePoints: [{ x: rawA, y: pointCheck.value }],
      trapezoidNodes: [{ x: rawA, y: pointCheck.value }],
      nodesTruncated: false,
      appVersion: APP_VERSION,
    };
  }

  const reversedBounds = rawB < rawA;
  const a = reversedBounds ? rawB : rawA;
  const b = reversedBounds ? rawA : rawB;
  const sign = reversedBounds ? -1 : 1;

  // 4. Pre-screen endpoints and dense interior grid for singularities/discontinuities
  let prevX: number | null = null;
  let prevY: number | null = null;
  const gridStep = (b - a) / SINGULARITY_CHECK_POINTS;

  for (let i = 0; i <= SINGULARITY_CHECK_POINTS; i += 1) {
    if (i % 128 === 0 && nowMs() - startedAt > MAX_EXEC_TIME_MS) {
      return {
        ok: false,
        expressionLatex: parsed.latex,
        issue: {
          code: 'EVAL_TIMEOUT',
          message: 'Evaluation exceeded maximum allowed time budget (500 ms).',
        },
      };
    }
    const x = a + gridStep * i;
    const res = evalAt(x);
    if (!res.ok) {
      return {
        ok: false,
        expressionLatex: parsed.latex,
        issue: {
          code:
            res.code === 'DOMAIN_ERROR' ? 'DOMAIN_ERROR' : 'SINGULARITY_DETECTED',
          message: `${res.message} (at ${variable} ≈ ${x.toPrecision(6)})`,
          atX: x,
        },
      };
    }
    // Check for extreme blow-up suggesting a pole very close to a sample point
    if (Math.abs(res.value) > 1e9) {
      return {
        ok: false,
        expressionLatex: parsed.latex,
        issue: {
          code: 'SINGULARITY_DETECTED',
          message: `Possible pole or unbounded discontinuity detected near ${variable} ≈ ${x.toPrecision(6)} (|f(${variable})| > 10⁹).`,
          atX: x,
        },
      };
    }

    // Bisect suspicious brackets where a sign flip and large magnitude jump indicate a vertical asymptote
    if (
      prevX !== null &&
      prevY !== null &&
      prevY * res.value < 0 &&
      Math.max(Math.abs(prevY), Math.abs(res.value)) > 25 &&
      Math.abs(res.value - prevY) / gridStep > 1e4
    ) {
      let lo = prevX;
      let hi = x;
      let loY = prevY;
      for (let iter = 0; iter < 32; iter += 1) {
        const mid = 0.5 * (lo + hi);
        const midRes = evalAt(mid);
        if (!midRes.ok) {
          return {
            ok: false,
            expressionLatex: parsed.latex,
            issue: {
              code:
                midRes.code === 'DOMAIN_ERROR' ? 'DOMAIN_ERROR' : 'SINGULARITY_DETECTED',
              message: `${midRes.message} (at ${variable} ≈ ${mid.toPrecision(6)})`,
              atX: mid,
            },
          };
        }
        if (Math.abs(midRes.value) > 1e6) {
          return {
            ok: false,
            expressionLatex: parsed.latex,
            issue: {
              code: 'SINGULARITY_DETECTED',
              message: `Vertical asymptote / pole detected near ${variable} ≈ ${mid.toPrecision(6)}.`,
              atX: mid,
            },
          };
        }
        if (loY * midRes.value < 0) {
          hi = mid;
        } else {
          lo = mid;
          loY = midRes.value;
        }
      }
      // If magnitude stayed unboundedly huge across bisection, treat as pole
      const finalCheck = evalAt(0.5 * (lo + hi));
      if (!finalCheck.ok || Math.abs(finalCheck.value) > 1e4) {
        return {
          ok: false,
          expressionLatex: parsed.latex,
          issue: {
            code: 'SINGULARITY_DETECTED',
            message: `Vertical asymptote / pole detected near ${variable} ≈ ${(0.5 * (lo + hi)).toPrecision(6)}.`,
            atX: 0.5 * (lo + hi),
          },
        };
      }
    }

    prevX = x;
    prevY = res.value;
  }

  // 5. Composite Trapezoidal Rule
  const h = (b - a) / n;
  const fa = evalAt(a);
  const fb = evalAt(b);
  if (!fa.ok || !fb.ok) {
    return {
      ok: false,
      expressionLatex: parsed.latex,
      issue: {
        code: 'SINGULARITY_DETECTED',
        message: (!fa.ok ? fa.message : fb.ok ? '' : fb.message) || 'Endpoint evaluation failed.',
        atX: !fa.ok ? a : b,
      },
    };
  }

  let sum = 0.5 * (fa.value + fb.value);
  const drawNodes = n <= MAX_DRAWN_TRAPEZOIDS;
  const trapezoidNodes: PlotPoint[] = [{ x: a, y: fa.value }];

  for (let i = 1; i < n; i += 1) {
    if (i % 512 === 0 && nowMs() - startedAt > MAX_EXEC_TIME_MS) {
      return {
        ok: false,
        expressionLatex: parsed.latex,
        issue: {
          code: 'EVAL_TIMEOUT',
          message: 'Quadrature exceeded maximum allowed time budget (500 ms).',
        },
      };
    }
    const xi = a + i * h;
    const ri = evalAt(xi);
    if (!ri.ok) {
      return {
        ok: false,
        expressionLatex: parsed.latex,
        issue: {
          code: ri.code === 'DOMAIN_ERROR' ? 'DOMAIN_ERROR' : 'SINGULARITY_DETECTED',
          message: `${ri.message} (at ${variable} ≈ ${xi.toPrecision(6)})`,
          atX: xi,
        },
      };
    }
    sum += ri.value;
    if (drawNodes) {
      trapezoidNodes.push({ x: xi, y: ri.value });
    }
  }
  if (drawNodes) {
    trapezoidNodes.push({ x: b, y: fb.value });
  } else {
    // Downsample nodes evenly solely for visual display when N > 48
    for (let i = 1; i < MAX_DRAWN_TRAPEZOIDS; i += 1) {
      const xi = a + ((b - a) * i) / MAX_DRAWN_TRAPEZOIDS;
      const ri = evalAt(xi);
      if (ri.ok) trapezoidNodes.push({ x: xi, y: ri.value });
    }
    trapezoidNodes.push({ x: b, y: fb.value });
  }

  const resultValue = sign * h * sum;

  // 6. Estimate theoretical error bound |R_N| <= (b - a)^3 / (12 N^2) * max|f''|
  const estimatedM2 = estimateMaxSecondDerivative(evalAt, a, b);
  const theoreticalBound =
    estimatedM2 !== null
      ? (Math.pow(b - a, 3) / (12 * n * n)) * estimatedM2
      : null;

  // 7. Independent verification: Composite 16-point Gauss-Legendre (64 panels)
  const glRes = compositeGaussLegendre16(evalAt, a, b, 64);
  const referenceValue = glRes.ok ? sign * glRes.value : null;

  // Also check consistency with a finer 128-panel Gauss-Legendre run solely to flag unresolved oscillation
  const glCheck = glRes.ok ? compositeGaussLegendre16(evalAt, a, b, 128) : null;
  const refDisagreement =
    glRes.ok && glCheck && glCheck.ok
      ? Math.abs(sign * glRes.value - sign * glCheck.value)
      : null;

  const hasExact = typeof input.exactValue === 'number' && Number.isFinite(input.exactValue);
  const targetValue = hasExact ? (input.exactValue as number) : referenceValue;
  const empiricalSource: 'exact' | 'independent_reference' | null = hasExact
    ? 'exact'
    : referenceValue !== null
      ? 'independent_reference'
      : null;

  const empiricalError =
    targetValue !== null ? Math.abs(resultValue - targetValue) : null;

  // Relative error guard: warn if reference is near zero
  const nearZeroRef = targetValue !== null && Math.abs(targetValue) < 1e-10;
  const relativeError =
    empiricalError !== null && targetValue !== null && !nearZeroRef
      ? empiricalError / Math.abs(targetValue)
      : null;

  // Determine honest verification status
  let verificationStatus: VerificationStatus = 'unverified';
  if (targetValue === null) {
    verificationStatus = 'unverified';
  } else if (refDisagreement !== null && refDisagreement > 1e-5 * Math.max(1, Math.abs(targetValue))) {
    verificationStatus = 'warning';
  } else if (nearZeroRef) {
    verificationStatus = empiricalError !== null && empiricalError < 1e-4 ? 'verified' : 'warning';
  } else if (relativeError !== null && relativeError <= 1e-2) {
    verificationStatus = 'verified';
  } else {
    verificationStatus = 'warning';
  }

  // 8. Sample smooth curve for visualization
  const samplePoints: PlotPoint[] = [];
  for (let i = 0; i <= MAX_PLOT_SAMPLES; i += 1) {
    const x = a + ((b - a) * i) / MAX_PLOT_SAMPLES;
    const r = evalAt(x);
    if (r.ok && Number.isFinite(r.value)) {
      samplePoints.push({ x, y: r.value });
    }
  }

  return {
    ok: true,
    expressionRaw: input.expression.trim(),
    expressionLatex: parsed.latex,
    astNodeCount: parsed.nodeCount,
    astDepth: parsed.depth,
    variable,
    lowerBoundRaw: input.lowerBoundRaw.trim(),
    upperBoundRaw: input.upperBoundRaw.trim(),
    lowerBound: rawA,
    upperBound: rawB,
    reversedBounds,
    methodCode: 'composite_trapezoidal',
    parameters: {
      n,
      stepSize: h,
      evaluationPoints: n + 1,
    },
    resultValue,
    theoreticalBound,
    estimatedM2,
    theoreticalNoteKey: estimatedM2 !== null ? 'estimated_m2' : 'unavailable_non_smooth',
    referenceMethod: 'composite_gauss_legendre_16x64',
    referenceValue,
    exactValue: hasExact ? (input.exactValue as number) : null,
    exactLabel: hasExact ? (input.exactLabel ?? null) : null,
    empiricalError,
    empiricalSource,
    relativeError,
    relativeWarning: nearZeroRef,
    verificationStatus,
    elapsedMs: nowMs() - startedAt,
    samplePoints,
    trapezoidNodes,
    nodesTruncated: !drawNodes,
    appVersion: APP_VERSION,
  };
}
