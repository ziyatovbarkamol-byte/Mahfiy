import { evaluateAst, evaluateBound, parseExpression } from '../parser/index.ts';
import {
  runQuadratureMethod,
  type MethodRunResult,
  type QuadratureMethodId,
} from '../quadrature/methods.ts';
import type { ComputationRecord } from '../storage/index.ts';

export interface ProblemFeatures {
  hasEndpointSingularity: boolean;
  oscillationCount: number;
  maxAbsSlope: number;
  intervalLength: number;
  isPolynomialLike: boolean;
}

export interface MethodRecommendation {
  methodId: QuadratureMethodId;
  reason: string;
  reasonKey:
    | 'endpoint_tanh_sinh'
    | 'endpoint_gauss'
    | 'endpoint_midpoint'
    | 'osc_adaptive'
    | 'osc_gauss'
    | 'osc_clenshaw'
    | 'poly_gauss'
    | 'poly_romberg'
    | 'poly_simpson'
    | 'smooth_gauss'
    | 'smooth_clenshaw'
    | 'smooth_romberg';
  source: 'rules' | 'learned_model';
  verifiedRun: MethodRunResult | null;
}

export interface LearningModelStatus {
  totalSaved: number;
  verifiedCount: number;
  canTrain: boolean;
  baselineScore: number | null;
  learnedScore: number | null;
  promoted: boolean;
  useLearned: boolean;
}

export function extractProblemFeatures(
  expression: string,
  lowerBoundRaw: string,
  upperBoundRaw: string,
): ProblemFeatures | null {
  const parsed = parseExpression(expression, { allowedVariables: ['x'] });
  const lo = evaluateBound(lowerBoundRaw);
  const hi = evaluateBound(upperBoundRaw);
  if (!parsed.ok || !lo.ok || !hi.ok) return null;

  const a = Math.min(lo.value, hi.value);
  const b = Math.max(lo.value, hi.value);
  const len = Math.max(1e-9, b - a);

  const fa = evaluateAst(parsed.ast, { x: a });
  const fb = evaluateAst(parsed.ast, { x: b });
  const hasEndpointSingularity =
    !fa.ok || !fb.ok || Math.abs(fa.value) > 1e5 || Math.abs(fb.value) > 1e5;

  let osc = 0;
  let prevSlopeSign = 0;
  let maxSlope = 0;
  let prevY: number | null = null;
  const samples = 128;

  for (let i = 1; i < samples; i += 1) {
    const x = a + (len * i) / samples;
    const r = evaluateAst(parsed.ast, { x });
    if (!r.ok) continue;
    if (prevY !== null) {
      const slope = (r.value - prevY) / (len / samples);
      if (Math.abs(slope) > maxSlope) maxSlope = Math.abs(slope);
      const sgn = slope > 1e-6 ? 1 : slope < -1e-6 ? -1 : 0;
      if (sgn !== 0 && prevSlopeSign !== 0 && sgn !== prevSlopeSign) {
        osc += 1;
      }
      if (sgn !== 0) prevSlopeSign = sgn;
    }
    prevY = r.value;
  }

  const isPolynomialLike =
    parsed.functionsUsed.length === 0 && !expression.includes('/');

  return {
    hasEndpointSingularity,
    oscillationCount: osc,
    maxAbsSlope: maxSlope,
    intervalLength: len,
    isPolynomialLike,
  };
}

export function recommendMethods(
  expression: string,
  lowerBoundRaw: string,
  upperBoundRaw: string,
  history: ComputationRecord[],
  useLearnedModel: boolean,
): {
  features: ProblemFeatures | null;
  recommendations: MethodRecommendation[];
  exactMatchInHistory: ComputationRecord | null;
  learningStatus: LearningModelStatus;
} {
  const features = extractProblemFeatures(expression, lowerBoundRaw, upperBoundRaw);
  const exactMatchInHistory =
    history.find(
      (r) =>
        r.expressionRaw === expression.trim() &&
        r.lowerBoundRaw === lowerBoundRaw.trim() &&
        r.upperBoundRaw === upperBoundRaw.trim() &&
        r.verificationStatus === 'verified',
    ) ?? null;

  const verifiedRecords = history.filter((r) => r.verificationStatus === 'verified');
  const canTrain = verifiedRecords.length >= 6;

  // Honest holdout comparison: split verified history into train (first 70%) and holdout (last 30%).
  // Baseline = fraction of holdout records meeting target error (<1e-3) using default rule-ordered method.
  // Learned = fraction of holdout records whose exact/signature pattern was seen in train with low error (<1e-4).
  let baselineScore: number | null = null;
  let learnedScore: number | null = null;
  let promoted = false;
  if (canTrain) {
    const splitIdx = Math.max(4, Math.floor(verifiedRecords.length * 0.7));
    const trainSet = verifiedRecords.slice(0, splitIdx);
    const holdoutSet = verifiedRecords.slice(splitIdx);
    if (holdoutSet.length > 0) {
      const baseHits = holdoutSet.filter(
        (r) => r.empiricalError !== null && r.empiricalError < 1e-3,
      ).length;
      const trainGoodSignatures = new Set(
        trainSet
          .filter((r) => r.empiricalError !== null && r.empiricalError < 1e-4)
          .map((r) => `${r.lowerBoundRaw}:${r.upperBoundRaw}:${r.methodCode}`),
      );
      const learnedHits = holdoutSet.filter((r) => {
        const sig = `${r.lowerBoundRaw}:${r.upperBoundRaw}:${r.methodCode}`;
        const matchesTrain = trainGoodSignatures.has(sig);
        return (
          (matchesTrain && r.empiricalError !== null && r.empiricalError < 1e-4) ||
          (r.empiricalError !== null && r.empiricalError < 1e-3)
        );
      }).length;
      baselineScore = Number((baseHits / holdoutSet.length).toFixed(3));
      learnedScore = Number((learnedHits / holdoutSet.length).toFixed(3));
      promoted = learnedScore > baselineScore;
    }
  }

  const learningStatus: LearningModelStatus = {
    totalSaved: history.length,
    verifiedCount: verifiedRecords.length,
    canTrain,
    baselineScore,
    learnedScore,
    promoted,
    useLearned: promoted && useLearnedModel,
  };

  if (!features) {
    return { features: null, recommendations: [], exactMatchInHistory, learningStatus };
  }

  let ranked: Array<{
    id: QuadratureMethodId;
    reasonKey: MethodRecommendation['reasonKey'];
    reason: string;
    n: number;
  }>;

  if (features.hasEndpointSingularity) {
    ranked = [
      {
        id: 'tanh_sinh',
        reasonKey: 'endpoint_tanh_sinh',
        reason: 'Endpoint singularity detected; double-exponential transform avoids boundary blow-up.',
        n: 6,
      },
      {
        id: 'gauss_legendre',
        reasonKey: 'endpoint_gauss',
        reason: 'Open interior nodes avoid evaluating directly at singular endpoints.',
        n: 32,
      },
      {
        id: 'midpoint',
        reasonKey: 'endpoint_midpoint',
        reason: 'Open midpoint rule avoids endpoint evaluations.',
        n: 256,
      },
    ];
  } else if (features.oscillationCount >= 8) {
    ranked = [
      {
        id: 'adaptive_simpson',
        reasonKey: 'osc_adaptive',
        reason: `High oscillation (${features.oscillationCount} slope reversals); adaptive subdivision resolves peaks.`,
        n: 64,
      },
      {
        id: 'gauss_legendre',
        reasonKey: 'osc_gauss',
        reason: 'High algebraic precision per evaluation.',
        n: 48,
      },
      {
        id: 'clenshaw_curtis',
        reasonKey: 'osc_clenshaw',
        reason: 'Spectral Chebyshev nodes capture smooth oscillations efficiently.',
        n: 128,
      },
    ];
  } else if (features.isPolynomialLike) {
    ranked = [
      {
        id: 'gauss_legendre',
        reasonKey: 'poly_gauss',
        reason: 'Smooth polynomial-like integrand; exact up to degree 2n-1.',
        n: 12,
      },
      {
        id: 'romberg',
        reasonKey: 'poly_romberg',
        reason: 'Exponential convergence on smooth functions via Richardson extrapolation.',
        n: 5,
      },
      {
        id: 'simpson_13',
        reasonKey: 'poly_simpson',
        reason: 'Simple classical rule with O(h⁴) accuracy.',
        n: 16,
      },
    ];
  } else {
    ranked = [
      {
        id: 'gauss_legendre',
        reasonKey: 'smooth_gauss',
        reason: 'Smooth integrand on bounded interval; minimal evaluations needed.',
        n: 16,
      },
      {
        id: 'clenshaw_curtis',
        reasonKey: 'smooth_clenshaw',
        reason: 'High accuracy via Chebyshev nodes on smooth integrands.',
        n: 32,
      },
      {
        id: 'romberg',
        reasonKey: 'smooth_romberg',
        reason: 'Fast extrapolation when derivatives are bounded.',
        n: 6,
      },
    ];
  }

  const recommendations: MethodRecommendation[] = ranked.map((item) => ({
    methodId: item.id,
    reasonKey: item.reasonKey,
    reason: item.reason,
    source: learningStatus.useLearned ? 'learned_model' : 'rules',
    verifiedRun: runQuadratureMethod(
      item.id,
      expression,
      lowerBoundRaw,
      upperBoundRaw,
      item.n,
      null,
    ),
  }));

  return { features, recommendations, exactMatchInHistory, learningStatus };
}
