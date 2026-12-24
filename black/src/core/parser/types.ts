export type TokenType =
  | 'NUMBER'
  | 'IDENTIFIER'
  | 'OPERATOR'
  | 'LPAREN'
  | 'RPAREN'
  | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  position: number;
}

export type BinaryOperator = '+' | '-' | '*' | '/' | '^';
export type UnaryOperator = '+' | '-';

export type AllowedConstant = 'pi' | 'e' | 'tau';

export type AllowedFunction =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'cot'
  | 'asin'
  | 'acos'
  | 'atan'
  | 'sinh'
  | 'cosh'
  | 'tanh'
  | 'exp'
  | 'ln'
  | 'log'
  | 'log10'
  | 'sqrt'
  | 'cbrt'
  | 'abs'
  | 'floor'
  | 'ceil'
  | 'sign';

export type AstNode =
  | { type: 'NumberLiteral'; value: number; raw: string }
  | { type: 'Constant'; name: AllowedConstant }
  | { type: 'Variable'; name: string }
  | { type: 'UnaryOp'; op: UnaryOperator; operand: AstNode }
  | { type: 'BinaryOp'; op: BinaryOperator; left: AstNode; right: AstNode }
  | { type: 'FunctionCall'; name: AllowedFunction; argument: AstNode };

export type ParserErrorCode =
  | 'EMPTY_EXPRESSION'
  | 'EXPRESSION_TOO_LONG'
  | 'INVALID_CHARACTER'
  | 'INVALID_NUMBER'
  | 'FORBIDDEN_IDENTIFIER'
  | 'UNKNOWN_IDENTIFIER'
  | 'UNKNOWN_FUNCTION'
  | 'UNEXPECTED_TOKEN'
  | 'MISSING_PAREN'
  | 'EMPTY_PARENS'
  | 'FUNCTION_NEEDS_PARENS'
  | 'MAX_DEPTH_EXCEEDED'
  | 'MAX_NODES_EXCEEDED';

export interface ParserError {
  code: ParserErrorCode;
  message: string;
  position?: number;
  token?: string;
}

export interface ParseSuccess {
  ok: true;
  ast: AstNode;
  tokens: Token[];
  latex: string;
  nodeCount: number;
  depth: number;
  variablesUsed: string[];
  functionsUsed: AllowedFunction[];
}

export interface ParseFailure {
  ok: false;
  error: ParserError;
  tokens?: Token[];
}

export type ParseResult = ParseSuccess | ParseFailure;

export const PARSER_LIMITS = {
  MAX_EXPR_LENGTH: 256,
  MAX_AST_NODES: 128,
  MAX_DEPTH: 24,
  MAX_EVAL_TIME_MS: 500,
} as const;

export const ALLOWED_CONSTANTS: ReadonlySet<AllowedConstant> = new Set([
  'pi',
  'e',
  'tau',
]);

export const CONSTANT_VALUES: Readonly<Record<AllowedConstant, number>> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

export const ALLOWED_FUNCTIONS: ReadonlySet<AllowedFunction> = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'exp',
  'ln',
  'log',
  'log10',
  'sqrt',
  'cbrt',
  'abs',
  'floor',
  'ceil',
  'sign',
]);

export const FORBIDDEN_IDENTIFIERS: ReadonlySet<string> = new Set([
  'eval',
  'function',
  'window',
  'document',
  'global',
  'globalthis',
  'process',
  'constructor',
  'prototype',
  '__proto__',
  'fetch',
  'import',
  'require',
  'alert',
  'settimeout',
  'setinterval',
  'module',
  'exports',
]);
