import { evaluateAst, evaluateBound, parseExpression } from '../parser/index.ts';
import { computeTrapezoidalIntegral } from '../quadrature/index.ts';
import { runQuadratureMethod } from '../quadrature/methods.ts';
import { solveSobolevOptimal } from '../sobolev/sobolev.ts';
import {
  solveFredholm1Tikhonov,
  solveFredholm2,
  solveNonlinearVolterra,
  solveVolterra2,
} from '../equations/integralEquations.ts';
import {
  ComputationRecordSchema,
  createRecordFromResult,
  serializeRecordsToCsv,
  serializeRecordsToJson,
} from '../storage/index.ts';
import { exportHistoryToPython } from '../reports/exportReports.ts';

export interface TestCaseResult {
  group: string;
  name: string;
  passed: boolean;
  detail: string;
}

export interface TestSuiteReport {
  passed: number;
  failed: number;
  total: number;
  durationMs: number;
  cases: TestCaseResult[];
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function approxEqual(actual: number, expected: number, tol: number): boolean {
  return Number.isFinite(actual) && Math.abs(actual - expected) <= tol;
}

export function runStage1TestSuite(): TestSuiteReport {
  const started = nowMs();
  const cases: TestCaseResult[] = [];

  const record = (group: string, name: string, passed: boolean, detail: string) => {
    cases.push({ group, name, passed, detail });
  };

  // --- 1. Parser Security Tests ---
  const maliciousInputs = [
    'eval("1+1")',
    'window.alert(1)',
    'constructor(x)',
    '__proto__',
    'fetch("https://example.com")',
    'alert(1)',
  ];
  for (const expr of maliciousInputs) {
    const res = parseExpression(expr, { allowedVariables: ['x'] });
    record(
      'Parser Security',
      `Rejects "${expr}"`,
      !res.ok,
      !res.ok ? `Rejected (${res.error.code})` : 'SECURITY FAIL: accepted!',
    );
  }

  // Length limit
  const longExpr = 'x + '.repeat(80) + '1';
  const longRes = parseExpression(longExpr);
  record(
    'Parser Security',
    'Rejects oversized expression (>256 chars)',
    !longRes.ok && longRes.error.code === 'EXPRESSION_TOO_LONG',
    !longRes.ok ? longRes.error.code : 'Accepted unexpectedly',
  );

  // Nesting depth limit
  const deepExpr = '('.repeat(30) + 'x' + ')'.repeat(30);
  const deepRes = parseExpression(deepExpr);
  record(
    'Parser Security',
    'Rejects deeply nested parentheses (>24)',
    !deepRes.ok && deepRes.error.code === 'MAX_DEPTH_EXCEEDED',
    !deepRes.ok ? deepRes.error.code : 'Accepted unexpectedly',
  );

  // --- 2. Parser Precedence & Evaluation Tests ---
  const pPow = parseExpression('2^3^2');
  const vPow = pPow.ok ? evaluateAst(pPow.ast, {}) : null;
  record(
    'Parser Math',
    'Right-associative power: 2^3^2 = 512',
    Boolean(vPow && vPow.ok && vPow.value === 512),
    vPow && vPow.ok ? `Got ${vPow.value}` : 'Parse/eval failed',
  );

  const pNeg = parseExpression('-x^2');
  const vNeg = pNeg.ok ? evaluateAst(pNeg.ast, { x: 3 }) : null;
  record(
    'Parser Math',
    'Unary minus precedence: -x^2 at x=3 is -9',
    Boolean(vNeg && vNeg.ok && vNeg.value === -9),
    vNeg && vNeg.ok ? `Got ${vNeg.value}` : 'Parse/eval failed',
  );

  const pTrig = parseExpression('sin(pi/2) + ln(e) + exp(0)');
  const vTrig = pTrig.ok ? evaluateAst(pTrig.ast, {}) : null;
  record(
    'Parser Math',
    'Constants & functions: sin(pi/2)+ln(e)+exp(0) = 3',
    Boolean(vTrig && vTrig.ok && approxEqual(vTrig.value, 3, 1e-12)),
    vTrig && vTrig.ok ? `Got ${vTrig.value}` : 'Parse/eval failed',
  );

  const bPi = evaluateBound('pi/4');
  record(
    'Parser Math',
    'Constant bound evaluation: pi/4',
    bPi.ok && approxEqual(bPi.value, Math.PI / 4, 1e-12),
    bPi.ok ? `Got ${bPi.value.toFixed(8)}` : bPi.message,
  );

  // Shorthand & natural manual typing tests
  const shorthandCases: Array<{ expr: string; x: number; expected: number; label: string }> = [
    { expr: '2x + 3', x: 4, expected: 11, label: 'Implicit mult: 2x + 3 at x=4 = 11' },
    { expr: 'x² + 2x', x: 3, expected: 15, label: 'Unicode superscript: x² + 2x at x=3 = 15' },
    { expr: 'x**2', x: 5, expected: 25, label: 'Python power: x**2 at x=5 = 25' },
    { expr: '2sin(pi/2)', x: 0, expected: 2, label: 'Implicit func mult: 2sin(pi/2) = 2' },
    { expr: '√(9) + √x', x: 16, expected: 7, label: 'Square root symbol: √(9)+√x at x=16 = 7' },
    { expr: 'f(x) = (x+1)(x-1)', x: 3, expected: 8, label: 'Prefix + paren mult: f(x)=(x+1)(x-1) at x=3 = 8' },
    { expr: '0,5 + 1,5', x: 0, expected: 2, label: 'Comma decimals: 0,5 + 1,5 = 2' },
    { expr: 'sin(x)cos(x)', x: Math.PI / 4, expected: 0.5, label: 'Adjacent funcs: sin(x)cos(x) at π/4 = 0.5' },
  ];
  for (const sc of shorthandCases) {
    const p = parseExpression(sc.expr, { allowedVariables: ['x'] });
    const v = p.ok ? evaluateAst(p.ast, { x: sc.x }) : null;
    record(
      'Parser Shorthand',
      sc.label,
      Boolean(v && v.ok && approxEqual(v.value, sc.expected, 1e-12)),
      v && v.ok ? `Got ${v.value.toFixed(6)}` : p.ok ? 'Eval failed' : p.error.message,
    );
  }

  // --- 3. Quadrature Exactness & Accuracy Tests ---
  const lin = computeTrapezoidalIntegral({
    expression: '3*x + 2',
    lowerBoundRaw: '0',
    upperBoundRaw: '4',
    n: 1,
    exactValue: 32,
  });
  record(
    'Quadrature',
    'Linear exactness (N=1): ∫₀⁴ (3x+2) dx = 32',
    lin.ok && approxEqual(lin.resultValue, 32, 1e-12),
    lin.ok ? `Got ${lin.resultValue.toFixed(10)}` : lin.issue.message,
  );

  const expRes = computeTrapezoidalIntegral({
    expression: 'exp(x)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    n: 64,
    exactValue: Math.E - 1,
  });
  record(
    'Quadrature',
    'exp(x) on [0,1] (N=64) matches e-1',
    expRes.ok &&
      approxEqual(expRes.resultValue, Math.E - 1, 1e-4) &&
      expRes.theoreticalBound !== null &&
      expRes.empiricalError !== null &&
      expRes.empiricalError <= expRes.theoreticalBound * 1.05,
    expRes.ok
      ? `val=${expRes.resultValue.toFixed(8)}, err=${expRes.empiricalError?.toExponential(2)}, bound=${expRes.theoreticalBound?.toExponential(2)}`
      : expRes.issue.message,
  );

  const sinRes = computeTrapezoidalIntegral({
    expression: 'sin(x)',
    lowerBoundRaw: '0',
    upperBoundRaw: 'pi',
    n: 64,
    exactValue: 2,
  });
  record(
    'Quadrature',
    'sin(x) on [0,π] (N=64) matches 2',
    sinRes.ok && approxEqual(sinRes.resultValue, 2, 1e-3),
    sinRes.ok
      ? `val=${sinRes.resultValue.toFixed(8)}, err=${sinRes.empiricalError?.toExponential(2)}`
      : sinRes.issue.message,
  );

  const ratRes = computeTrapezoidalIntegral({
    expression: '1 / (1 + x^2)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    n: 64,
    exactValue: Math.PI / 4,
  });
  record(
    'Quadrature',
    '1/(1+x²) on [0,1] matches π/4',
    ratRes.ok && approxEqual(ratRes.resultValue, Math.PI / 4, 1e-4),
    ratRes.ok
      ? `val=${ratRes.resultValue.toFixed(8)}, ref=${ratRes.referenceValue?.toFixed(8)}`
      : ratRes.issue.message,
  );

  // O(1/N^2) convergence test on x^2
  const c1 = computeTrapezoidalIntegral({
    expression: 'x^2',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    n: 16,
    exactValue: 1 / 3,
  });
  const c2 = computeTrapezoidalIntegral({
    expression: 'x^2',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    n: 32,
    exactValue: 1 / 3,
  });
  const ratio =
    c1.ok && c2.ok && c1.empiricalError && c2.empiricalError
      ? c1.empiricalError / c2.empiricalError
      : 0;
  record(
    'Quadrature',
    'Second-order convergence: doubling N reduces error ~4×',
    approxEqual(ratio, 4.0, 0.05),
    `Observed ratio: ${ratio.toFixed(4)} (expected 4.0000)`,
  );

  // Independent verification check (method !== referenceMethod)
  record(
    'Quadrature',
    'Independent verifier differs from primary method',
    expRes.ok && String(expRes.methodCode) !== String(expRes.referenceMethod),
    expRes.ok ? `${expRes.methodCode} vs ${expRes.referenceMethod}` : 'Failed',
  );

  // Reversed bounds sign check
  const rev = computeTrapezoidalIntegral({
    expression: 'x',
    lowerBoundRaw: '2',
    upperBoundRaw: '0',
    n: 4,
    exactValue: -2,
  });
  record(
    'Quadrature',
    'Reversed bounds [2,0] negates integral value',
    rev.ok && rev.reversedBounds && approxEqual(rev.resultValue, -2, 1e-12),
    rev.ok ? `Got ${rev.resultValue.toFixed(6)}` : rev.issue.message,
  );

  // Near-zero relative error warning
  const zeroInt = computeTrapezoidalIntegral({
    expression: 'sin(x)',
    lowerBoundRaw: '-1',
    upperBoundRaw: '1',
    n: 32,
    exactValue: 0,
  });
  record(
    'Quadrature',
    'Near-zero reference triggers relative error warning',
    zeroInt.ok && zeroInt.relativeWarning && zeroInt.relativeError === null,
    zeroInt.ok
      ? `relativeWarning=${zeroInt.relativeWarning}, relativeError=${String(zeroInt.relativeError)}`
      : zeroInt.issue.message,
  );

  // --- 4. Singularity & Domain Rejection Tests ---
  const sqrtSing = computeTrapezoidalIntegral({
    expression: '1 / sqrt(x)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    n: 32,
  });
  record(
    'Singularity Guards',
    'Flags endpoint singularity: 1/sqrt(x) on [0,1]',
    !sqrtSing.ok && sqrtSing.issue.code === 'SINGULARITY_DETECTED',
    !sqrtSing.ok ? `${sqrtSing.issue.code}: ${sqrtSing.issue.message}` : 'Missed singularity',
  );

  const tanPole = computeTrapezoidalIntegral({
    expression: 'tan(2*x)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    n: 32,
  });
  record(
    'Singularity Guards',
    'Flags interior pole: tan(2x) on [0,1] near π/4',
    !tanPole.ok && tanPole.issue.code === 'SINGULARITY_DETECTED',
    !tanPole.ok ? `${tanPole.issue.code}: ${tanPole.issue.message}` : 'Missed pole',
  );

  const lnDom = computeTrapezoidalIntegral({
    expression: 'ln(x)',
    lowerBoundRaw: '-1',
    upperBoundRaw: '1',
    n: 16,
  });
  record(
    'Singularity Guards',
    'Flags domain violation: ln(x) on [-1,1]',
    !lnDom.ok && lnDom.issue.code === 'DOMAIN_ERROR',
    !lnDom.ok ? `${lnDom.issue.code}: ${lnDom.issue.message}` : 'Missed domain error',
  );

  // --- 5. Storage Schema & Export Tests ---
  if (expRes.ok) {
    const rec = createRecordFromResult(expRes);
    const parsedRec = ComputationRecordSchema.safeParse(rec);
    const jsonStr = serializeRecordsToJson([rec]);
    const csvStr = serializeRecordsToCsv([rec]);
    record(
      'Storage',
      'Zod record validation & JSON/CSV export',
      parsedRec.success && jsonStr.includes('composite_trapezoidal') && csvStr.split('\n').length === 2,
      parsedRec.success ? `JSON ${jsonStr.length}B · CSV ${csvStr.split('\n').length} lines` : 'Validation failed',
    );
  } else {
    record('Storage', 'Zod record validation & JSON/CSV export', false, 'Skipped: prerequisite failed');
  }

  // --- 6. Stage 2 Modern Quadrature & N-Constraint Tests ---
  const simpOdd = runQuadratureMethod('simpson_13', 'x^2', '0', '1', 5, 1 / 3);
  record(
    'Modern Quadrature',
    'Simpson 1/3 rejects odd N=5',
    !simpOdd.ok && Boolean(simpOdd.errorReason?.includes('even')),
    simpOdd.errorReason ?? 'Accepted unexpectedly',
  );

  const simp38Bad = runQuadratureMethod('simpson_38', 'x^2', '0', '1', 4, 1 / 3);
  record(
    'Modern Quadrature',
    'Simpson 3/8 rejects N=4 (not divisible by 3)',
    !simp38Bad.ok && Boolean(simp38Bad.errorReason?.includes('3')),
    simp38Bad.errorReason ?? 'Accepted unexpectedly',
  );

  const glPoly5 = runQuadratureMethod('gauss_legendre', 'x^5', '0', '1', 3, 1 / 6);
  record(
    'Modern Quadrature',
    'Gauss-Legendre (order 3) exact on x⁵ [0,1] = 1/6',
    glPoly5.ok && glPoly5.value !== null && approxEqual(glPoly5.value, 1 / 6, 1e-12),
    glPoly5.ok && glPoly5.value !== null ? `Got ${glPoly5.value.toFixed(12)}` : glPoly5.errorReason ?? 'Fail',
  );

  const tsSqrt = runQuadratureMethod('tanh_sinh', '1/sqrt(x)', '0', '1', 6, 2);
  record(
    'Modern Quadrature',
    'Tanh-Sinh integrates 1/√x on [0,1] ≈ 2',
    tsSqrt.ok && tsSqrt.value !== null && approxEqual(tsSqrt.value, 2, 1e-4),
    tsSqrt.ok && tsSqrt.value !== null ? `Got ${tsSqrt.value.toFixed(8)}` : tsSqrt.errorReason ?? 'Fail',
  );

  // --- 7. Stage 3 Sobolev L2^(m)(0,1) Tests ---
  const sobM1 = solveSobolevOptimal(1, [0, 0.25, 0.5, 0.75, 1], 0, 1);
  record(
    'Sobolev L2^(m)',
    'm=1 equidistant gives trapezoidal weights & ||ℓ|| = h/√12',
    sobM1.ok && sobM1.trapezoidalCheck.matchesTrapezoidal,
    sobM1.ok
      ? `||ℓ||=${sobM1.normUnit.toExponential(4)}, expected=${sobM1.trapezoidalCheck.expectedNorm?.toExponential(4)}`
      : sobM1.errorReason ?? 'Fail',
  );

  const sobM2 = solveSobolevOptimal(2, [0, 0.2, 0.4, 0.6, 0.8, 1], 0, 1);
  record(
    'Sobolev L2^(m)',
    'm=2 Peano kernel norm ||K_m|| matches ||ℓ||',
    sobM2.ok && sobM2.peanoMatchesNorm && sobM2.momentMaxError < 1e-10,
    sobM2.ok
      ? `||ℓ||=${sobM2.normUnit.toExponential(4)}, ||K||=${sobM2.peanoL2Norm.toExponential(4)}, momentErr=${sobM2.momentMaxError.toExponential(1)}`
      : sobM2.errorReason ?? 'Fail',
  );

  // --- 8. Stages 5 & 6 Mandatory Integral Equation Tests ---
  const f2u = solveFredholm2({
    fExpr: 'x',
    kExpr: 'x*t',
    lambda: 1,
    a: 0,
    b: 1,
    n: 12,
    exactExpr: '1.5*x',
  });
  const f2uErr = f2u.outcomes[0]?.exactErrorInf ?? Infinity;
  record(
    'Integral Equations',
    'Fredholm II: u = x + ∫₀¹ x·t·u dt → unique u = 1.5x',
    f2u.status === 'unique' && f2uErr < 1e-8,
    `status=${f2u.status}, err=${f2uErr.toExponential(2)}`,
  );

  const f2none = solveFredholm2({
    fExpr: 'x',
    kExpr: 'x*t',
    lambda: 3,
    a: 0,
    b: 1,
    n: 12,
  });
  record(
    'Integral Equations',
    'Fredholm II: u = x + 3∫₀¹ x·t·u dt → no solution',
    f2none.status === 'no_solution',
    `status=${f2none.status}, det=${f2none.determinantN?.toExponential(2)}`,
  );

  const f2inf = solveFredholm2({
    fExpr: '0',
    kExpr: 'x*t',
    lambda: 3,
    a: 0,
    b: 1,
    n: 12,
  });
  record(
    'Integral Equations',
    'Fredholm II: u = 3∫₀¹ x·t·u dt → infinitely many (u=Cx)',
    f2inf.status === 'infinite',
    `status=${f2inf.status}, det=${f2inf.determinantN?.toExponential(2)}`,
  );

  const v2exp = solveVolterra2({
    fExpr: '1',
    kExpr: '1',
    lambda: 1,
    a: 0,
    b: 1,
    n: 64,
    exactExpr: 'exp(x)',
  });
  const v2Err = v2exp.outcomes[0]?.exactErrorInf ?? Infinity;
  record(
    'Integral Equations',
    'Volterra II: u = 1 + ∫₀ˣ u dt → eˣ',
    v2exp.status === 'unique' && v2Err < 1e-3,
    `status=${v2exp.status}, err=${v2Err.toExponential(2)}`,
  );

  const f1 = solveFredholm1Tikhonov({
    fExpr: '(exp(x)-1)/x',
    kExpr: 'exp(x*t)',
    a: 0,
    b: 1,
    n: 12,
    alpha: 1e-4,
  });
  const f1Curve = f1.outcomes[0]?.solutionCurve ?? [];
  const f1ErrFromOne = f1Curve.reduce((acc, p) => Math.max(acc, Math.abs(p.y - 1)), 0);
  record(
    'Integral Equations',
    'Fredholm I (Tikhonov): ∫₀¹ e^(xt) u dt = (eˣ−1)/x ≈ 1',
    f1.outcomes.length === 1 && f1.outcomes[0].ok && f1Curve.length === 12 && f1ErrFromOne < 0.15,
    `max|u-1|=${f1ErrFromOne.toExponential(2)}, residual=${f1.outcomes[0]?.residualInf?.toExponential(2) ?? '—'}`,
  );

  const nlBlow = solveNonlinearVolterra({
    fExpr: '1',
    nonlinExpr: 'u^2',
    lambda: 1,
    a: 0,
    b: 1,
    n: 64,
  });
  record(
    'Integral Equations',
    'Nonlinear Volterra: u = 1 + ∫₀ˣ u² dt detects blow-up / no real solution',
    nlBlow.status === 'no_solution',
    `status=${nlBlow.status} (${nlBlow.outcomes[1]?.errorReason ?? ''})`,
  );

  const sobM5 = solveSobolevOptimal(5, [0, 0.2, 0.4, 0.6, 0.8, 1], 0, 1);
  record(
    'Sobolev L2^(m)',
    'm=5 solves with exact polynomial moments up to degree 4',
    sobM5.ok && sobM5.momentMaxError < 1e-6,
    sobM5.ok
      ? `||ℓ||=${sobM5.normUnit.toExponential(3)}, momentErr=${sobM5.momentMaxError.toExponential(1)}, cond=${sobM5.conditionEstimate.toExponential(1)}`
      : sobM5.errorReason ?? 'Fail',
  );

  const pyScript = expRes.ok ? exportHistoryToPython([createRecordFromResult(expRes)]) : '';
  record(
    'Exports',
    'Python export compiles AST safely without eval()',
    pyScript.length > 0 && !pyScript.includes('eval(') && pyScript.includes('return np.exp(x)'),
    pyScript.includes('eval(') ? 'FAIL: contains eval(' : 'Pure Python/NumPy callable generated',
  );

  const passed = cases.filter((c) => c.passed).length;
  return {
    passed,
    failed: cases.length - passed,
    total: cases.length,
    durationMs: nowMs() - started,
    cases,
  };
}
