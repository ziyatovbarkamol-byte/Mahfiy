import { parseExpression } from './parser.ts';
import { CONSTANT_VALUES, type AstNode } from './types.ts';

export type EvalResult =
  | { ok: true; value: number }
  | { ok: false; code: 'DIVISION_BY_ZERO' | 'DOMAIN_ERROR' | 'POLE_SINGULARITY' | 'NON_FINITE' | 'UNKNOWN_VARIABLE'; message: string };

const ZERO_TOL = 1e-14;

export function evaluateAst(
  node: AstNode,
  scope: Readonly<Record<string, number>>,
): EvalResult {
  switch (node.type) {
    case 'NumberLiteral':
      return Number.isFinite(node.value)
        ? { ok: true, value: node.value }
        : { ok: false, code: 'NON_FINITE', message: 'Numeric value overflowed.' };

    case 'Constant':
      return { ok: true, value: CONSTANT_VALUES[node.name] };

    case 'Variable': {
      const val = scope[node.name];
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        return {
          ok: false,
          code: 'UNKNOWN_VARIABLE',
          message: `Variable "${node.name}" is undefined or non-finite.`,
        };
      }
      return { ok: true, value: val };
    }

    case 'UnaryOp': {
      const res = evaluateAst(node.operand, scope);
      if (!res.ok) return res;
      return { ok: true, value: node.op === '-' ? -res.value : res.value };
    }

    case 'BinaryOp': {
      const left = evaluateAst(node.left, scope);
      if (!left.ok) return left;
      const right = evaluateAst(node.right, scope);
      if (!right.ok) return right;

      let value: number;
      if (node.op === '+') {
        value = left.value + right.value;
      } else if (node.op === '-') {
        value = left.value - right.value;
      } else if (node.op === '*') {
        value = left.value * right.value;
      } else if (node.op === '/') {
        if (Math.abs(right.value) <= ZERO_TOL) {
          return {
            ok: false,
            code: 'DIVISION_BY_ZERO',
            message: 'Division by zero or near-zero denominator.',
          };
        }
        value = left.value / right.value;
      } else {
        // Power: guard negative base with non-integer exponent
        if (left.value < 0 && !Number.isInteger(right.value)) {
          return {
            ok: false,
            code: 'DOMAIN_ERROR',
            message: 'Negative base raised to non-integer exponent is undefined over ℝ.',
          };
        }
        if (left.value === 0 && right.value < 0) {
          return {
            ok: false,
            code: 'DIVISION_BY_ZERO',
            message: 'Zero raised to a negative power.',
          };
        }
        value = Math.pow(left.value, right.value);
      }

      if (!Number.isFinite(value)) {
        return {
          ok: false,
          code: 'NON_FINITE',
          message: 'Operation produced a non-finite result (∞ or NaN).',
        };
      }
      return { ok: true, value };
    }

    case 'FunctionCall': {
      const arg = evaluateAst(node.argument, scope);
      if (!arg.ok) return arg;
      const x = arg.value;
      let value: number;

      switch (node.name) {
        case 'sin':
          value = Math.sin(x);
          break;
        case 'cos':
          value = Math.cos(x);
          break;
        case 'tan':
          if (Math.abs(Math.cos(x)) <= 1e-10) {
            return {
              ok: false,
              code: 'POLE_SINGULARITY',
              message: 'tan(x) has a pole singularity where cos(x) = 0.',
            };
          }
          value = Math.tan(x);
          break;
        case 'cot':
          if (Math.abs(Math.sin(x)) <= 1e-10) {
            return {
              ok: false,
              code: 'POLE_SINGULARITY',
              message: 'cot(x) has a pole singularity where sin(x) = 0.',
            };
          }
          value = Math.cos(x) / Math.sin(x);
          break;
        case 'asin':
          if (x < -1 || x > 1) {
            return { ok: false, code: 'DOMAIN_ERROR', message: 'asin(x) is defined on [-1, 1].' };
          }
          value = Math.asin(x);
          break;
        case 'acos':
          if (x < -1 || x > 1) {
            return { ok: false, code: 'DOMAIN_ERROR', message: 'acos(x) is defined on [-1, 1].' };
          }
          value = Math.acos(x);
          break;
        case 'atan':
          value = Math.atan(x);
          break;
        case 'sinh':
          value = Math.sinh(x);
          break;
        case 'cosh':
          value = Math.cosh(x);
          break;
        case 'tanh':
          value = Math.tanh(x);
          break;
        case 'exp':
          value = Math.exp(x);
          break;
        case 'ln':
        case 'log':
          if (x <= 0) {
            return { ok: false, code: 'DOMAIN_ERROR', message: 'ln(x) is defined for x > 0.' };
          }
          value = Math.log(x);
          break;
        case 'log10':
          if (x <= 0) {
            return { ok: false, code: 'DOMAIN_ERROR', message: 'log10(x) is defined for x > 0.' };
          }
          value = Math.log10(x);
          break;
        case 'sqrt':
          if (x < 0) {
            return { ok: false, code: 'DOMAIN_ERROR', message: 'sqrt(x) is defined for x ≥ 0.' };
          }
          value = Math.sqrt(x);
          break;
        case 'cbrt':
          value = Math.cbrt(x);
          break;
        case 'abs':
          value = Math.abs(x);
          break;
        case 'floor':
          value = Math.floor(x);
          break;
        case 'ceil':
          value = Math.ceil(x);
          break;
        case 'sign':
          value = Math.sign(x);
          break;
      }

      if (!Number.isFinite(value)) {
        return {
          ok: false,
          code: 'NON_FINITE',
          message: `${node.name}(${x}) produced a non-finite value.`,
        };
      }
      return { ok: true, value };
    }
  }
}

export function evaluateBound(rawBound: string): { ok: true; value: number } | { ok: false; message: string } {
  const parsed = parseExpression(rawBound, { allowedVariables: [] });
  if (!parsed.ok) {
    return { ok: false, message: parsed.error.message };
  }
  const res = evaluateAst(parsed.ast, {});
  if (!res.ok) {
    return { ok: false, message: res.message };
  }
  return { ok: true, value: res.value };
}
