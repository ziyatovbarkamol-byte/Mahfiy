import type { AllowedFunction, AstNode } from './types.ts';

function getPrecedence(node: AstNode): number {
  switch (node.type) {
    case 'BinaryOp':
      if (node.op === '+' || node.op === '-') return 1;
      if (node.op === '*' || node.op === '/') return 2;
      if (node.op === '^') return 4;
      return 0;
    case 'UnaryOp':
      return 3;
    case 'FunctionCall':
    case 'NumberLiteral':
    case 'Constant':
    case 'Variable':
      return 5;
  }
}

const LATEX_FUNC_MAP: Readonly<Record<AllowedFunction, string>> = {
  sin: '\\sin',
  cos: '\\cos',
  tan: '\\tan',
  cot: '\\cot',
  asin: '\\arcsin',
  acos: '\\arccos',
  atan: '\\arctan',
  sinh: '\\sinh',
  cosh: '\\cosh',
  tanh: '\\tanh',
  exp: '\\exp',
  ln: '\\ln',
  log: '\\ln',
  log10: '\\log_{10}',
  sqrt: '\\sqrt',
  cbrt: '\\sqrt[3]',
  abs: '\\left|',
  floor: '\\lfloor',
  ceil: '\\lceil',
  sign: '\\operatorname{sgn}',
};

function wrapParens(latex: string, needParens: boolean): string {
  return needParens ? `\\left(${latex}\\right)` : latex;
}

export function astToLatex(node: AstNode): string {
  switch (node.type) {
    case 'NumberLiteral':
      return node.raw.replace(/[eE]([+-]?\d+)/, ' \\cdot 10^{$1}');

    case 'Constant':
      if (node.name === 'pi') return '\\pi';
      if (node.name === 'tau') return '2\\pi';
      return 'e';

    case 'Variable':
      return node.name;

    case 'UnaryOp': {
      const inner = astToLatex(node.operand);
      const needs =
        node.operand.type === 'BinaryOp' &&
        (node.operand.op === '+' || node.operand.op === '-');
      return `${node.op}${wrapParens(inner, needs)}`;
    }

    case 'BinaryOp': {
      if (node.op === '/') {
        return `\\frac{${astToLatex(node.left)}}{${astToLatex(node.right)}}`;
      }

      if (node.op === '^') {
        const leftLatex = astToLatex(node.left);
        const rightLatex = astToLatex(node.right);
        const leftNeedsParens =
          node.left.type === 'BinaryOp' ||
          node.left.type === 'UnaryOp' ||
          node.left.type === 'FunctionCall';
        return `${wrapParens(leftLatex, leftNeedsParens)}^{${rightLatex}}`;
      }

      const myPrec = getPrecedence(node);
      const leftPrec = getPrecedence(node.left);
      const rightPrec = getPrecedence(node.right);

      const leftLatex = wrapParens(astToLatex(node.left), leftPrec < myPrec);
      const rightNeedsParens =
        rightPrec < myPrec ||
        (node.op === '-' && node.right.type === 'BinaryOp' && (node.right.op === '+' || node.right.op === '-'));
      const rightLatex = wrapParens(astToLatex(node.right), rightNeedsParens);

      if (node.op === '*') {
        return `${leftLatex} \\cdot ${rightLatex}`;
      }
      return `${leftLatex} ${node.op} ${rightLatex}`;
    }

    case 'FunctionCall': {
      const arg = astToLatex(node.argument);
      if (node.name === 'sqrt') return `\\sqrt{${arg}}`;
      if (node.name === 'cbrt') return `\\sqrt[3]{${arg}}`;
      if (node.name === 'abs') return `\\left|${arg}\\right|`;
      if (node.name === 'floor') return `\\left\\lfloor ${arg} \\right\\rfloor`;
      if (node.name === 'ceil') return `\\left\\lceil ${arg} \\right\\rceil`;
      if (node.name === 'exp') return `e^{${arg}}`;
      return `${LATEX_FUNC_MAP[node.name]}\\left(${arg}\\right)`;
    }
  }
}
