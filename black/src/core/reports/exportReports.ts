import { parseExpression, type AstNode } from '../parser/index.ts';
import type { ComputationRecord } from '../storage/index.ts';

function astToPython(node: AstNode): string {
  switch (node.type) {
    case 'NumberLiteral':
      return String(node.value);
    case 'Constant':
      if (node.name === 'pi') return 'math.pi';
      if (node.name === 'tau') return 'math.tau';
      return 'math.e';
    case 'Variable':
      return node.name;
    case 'UnaryOp':
      return node.op === '-' ? `(-${astToPython(node.operand)})` : astToPython(node.operand);
    case 'BinaryOp': {
      const left = astToPython(node.left);
      const right = astToPython(node.right);
      const op = node.op === '^' ? '**' : node.op;
      return `(${left} ${op} ${right})`;
    }
    case 'FunctionCall': {
      const arg = astToPython(node.argument);
      const fnMap: Record<string, string> = {
        sin: 'np.sin',
        cos: 'np.cos',
        tan: 'np.tan',
        asin: 'np.arcsin',
        acos: 'np.arccos',
        atan: 'np.arctan',
        sinh: 'np.sinh',
        cosh: 'np.cosh',
        tanh: 'np.tanh',
        exp: 'np.exp',
        ln: 'np.log',
        log: 'np.log10',
        log10: 'np.log10',
        sqrt: 'np.sqrt',
        cbrt: 'np.cbrt',
        abs: 'np.abs',
        floor: 'np.floor',
        ceil: 'np.ceil',
        sign: 'np.sign',
      };
      if (node.name === 'cot') {
        return `(1.0 / np.tan(${arg}))`;
      }
      return `${fnMap[node.name] ?? `np.${node.name}`}(${arg})`;
    }
  }
}

export function exportHistoryToLatex(records: ComputationRecord[]): string {
  const date = new Date().toISOString().slice(0, 10);
  const rows = records
    .map(
      (r) =>
        `  $${r.expressionLatex}$ & $[${r.lowerBoundRaw}, ${r.upperBoundRaw}]$ & ${r.methodCode.replace(/_/g, '\\_')} ($N=${r.parameters.n}$) & ${r.resultValue.toFixed(8)} & ${r.empiricalError !== null ? r.empiricalError.toExponential(2) : '---'} & ${r.verificationStatus} \\\\`,
    )
    .join('\n');

  return `\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,amssymb,booktabs}
\\title{Optimal Quadrature Laboratory — Report}
\\date{${date}}
\\begin{document}
\\maketitle

\\section*{Computation Results}
\\begin{table}[h!]
\\centering
\\small
\\begin{tabular}{lllrrc}
\\toprule
Integrand & Bounds & Method & Result & Empirical Error & Status \\\\
\\midrule
${rows || '  \\multicolumn{6}{c}{No saved records} \\\\'}
\\bottomrule
\\end{tabular}
\\end{table}

\\end{document}
`;
}

export function exportHistoryToPython(records: ComputationRecord[]): string {
  const sample = records[0];
  const rawExpr = sample ? sample.expressionRaw : 'exp(x)';
  const parsed = parseExpression(rawExpr, { allowedVariables: ['x'] });
  const pyBody = parsed.ok ? astToPython(parsed.ast) : 'np.exp(x)';
  const a = sample ? sample.lowerBound : 0;
  const b = sample ? sample.upperBound : 1;
  const n = sample ? sample.parameters.n : 64;

  return `# Optimal Quadrature Laboratory — Reproducible Python Script
# Generated: ${new Date().toISOString()}
# Source expression: ${rawExpr.replace(/[\r\n]/g, ' ')}
import math
import numpy as np

def f(x):
    return ${pyBody}

def composite_trapezoidal(func, a, b, n):
    xs = np.linspace(a, b, n + 1)
    ys = np.array([func(float(val)) for val in xs], dtype=float)
    h = (b - a) / n
    return h * (0.5 * ys[0] + np.sum(ys[1:-1]) + 0.5 * ys[-1])

def composite_gauss_legendre(func, a, b, order=16, panels=64):
    nodes, weights = np.polynomial.legendre.leggauss(order)
    total = 0.0
    h = (b - a) / panels
    for p in range(panels):
        lo = a + p * h
        hi = lo + h
        mid = 0.5 * (lo + hi)
        half = 0.5 * (hi - lo)
        total += half * sum(w * func(float(mid + half * z)) for z, w in zip(nodes, weights))
    return total

if __name__ == "__main__":
    a, b, n = ${a}, ${b}, ${n}
    approx = composite_trapezoidal(f, a, b, n)
    ref = composite_gauss_legendre(f, a, b)
    print(f"Composite Trapezoidal (N={n}) on [{a}, {b}]: {approx:.12f}")
    print(f"Independent Gauss-Legendre (16x64):       {ref:.12f}")
    print(f"Empirical error:                          {abs(approx - ref):.4e}")
`;
}
