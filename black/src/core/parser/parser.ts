import { astToLatex } from './latex.ts';
import { tokenize } from './tokenizer.ts';
import {
  ALLOWED_CONSTANTS,
  ALLOWED_FUNCTIONS,
  FORBIDDEN_IDENTIFIERS,
  PARSER_LIMITS,
  type AllowedConstant,
  type AllowedFunction,
  type AstNode,
  type ParseResult,
  type ParserError,
  type Token,
} from './types.ts';

export interface ParseOptions {
  allowedVariables?: readonly string[];
}

class ParseAbort extends Error {
  constructor(public readonly detail: ParserError) {
    super(detail.message);
  }
}

class RecursiveDescentParser {
  private pos = 0;
  private nodeCount = 0;
  private maxDepth = 0;
  private readonly variablesUsed = new Set<string>();
  private readonly functionsUsed = new Set<AllowedFunction>();
  private readonly allowedVars: Set<string>;

  constructor(
    private readonly tokens: Token[],
    allowedVariables: readonly string[],
  ) {
    this.allowedVars = new Set(allowedVariables.map((v) => v.toLowerCase()));
  }

  private current(): Token {
    return this.tokens[this.pos] ?? this.tokens[this.tokens.length - 1];
  }

  private consume(): Token {
    const tok = this.current();
    if (this.pos < this.tokens.length - 1) {
      this.pos += 1;
    }
    return tok;
  }

  private countNode(depth: number): void {
    this.nodeCount += 1;
    if (depth > this.maxDepth) {
      this.maxDepth = depth;
    }
    if (depth > PARSER_LIMITS.MAX_DEPTH) {
      throw new ParseAbort({
        code: 'MAX_DEPTH_EXCEEDED',
        message: `Expression nesting exceeds maximum depth of ${PARSER_LIMITS.MAX_DEPTH}.`,
        position: this.current().position,
      });
    }
    if (this.nodeCount > PARSER_LIMITS.MAX_AST_NODES) {
      throw new ParseAbort({
        code: 'MAX_NODES_EXCEEDED',
        message: `Expression exceeds maximum AST node limit of ${PARSER_LIMITS.MAX_AST_NODES}.`,
        position: this.current().position,
      });
    }
  }

  public parse(): {
    ast: AstNode;
    nodeCount: number;
    depth: number;
    variablesUsed: string[];
    functionsUsed: AllowedFunction[];
  } {
    const ast = this.parseExpression(1);
    const trailing = this.current();
    if (trailing.type !== 'EOF') {
      throw new ParseAbort({
        code: 'UNEXPECTED_TOKEN',
        message: `Unexpected token "${trailing.value}". Use explicit "*" for multiplication.`,
        position: trailing.position,
        token: trailing.value,
      });
    }
    return {
      ast,
      nodeCount: this.nodeCount,
      depth: this.maxDepth,
      variablesUsed: Array.from(this.variablesUsed),
      functionsUsed: Array.from(this.functionsUsed),
    };
  }

  // expr := term (('+' | '-') term)*
  private parseExpression(depth: number): AstNode {
    if (depth > PARSER_LIMITS.MAX_DEPTH) {
      throw new ParseAbort({
        code: 'MAX_DEPTH_EXCEEDED',
        message: `Expression nesting exceeds maximum depth of ${PARSER_LIMITS.MAX_DEPTH}.`,
        position: this.current().position,
      });
    }
    let left = this.parseTerm(depth);
    while (
      this.current().type === 'OPERATOR' &&
      (this.current().value === '+' || this.current().value === '-')
    ) {
      const op = this.consume().value as '+' | '-';
      const right = this.parseTerm(depth);
      this.countNode(depth);
      left = { type: 'BinaryOp', op, left, right };
    }
    return left;
  }

  // term := unary (('*' | '/') unary)*
  private parseTerm(depth: number): AstNode {
    let left = this.parseUnary(depth);
    while (
      this.current().type === 'OPERATOR' &&
      (this.current().value === '*' || this.current().value === '/')
    ) {
      const op = this.consume().value as '*' | '/';
      const right = this.parseUnary(depth);
      this.countNode(depth);
      left = { type: 'BinaryOp', op, left, right };
    }
    return left;
  }

  // unary := ('+' | '-') unary | power
  private parseUnary(depth: number): AstNode {
    if (
      this.current().type === 'OPERATOR' &&
      (this.current().value === '+' || this.current().value === '-')
    ) {
      const op = this.consume().value as '+' | '-';
      const operand = this.parseUnary(depth + 1);
      this.countNode(depth);
      return { type: 'UnaryOp', op, operand };
    }
    return this.parsePower(depth);
  }

  // power := primary ('^' unary)?  (right-associative; -x^2 parses as -(x^2))
  private parsePower(depth: number): AstNode {
    const base = this.parsePrimary(depth);
    if (this.current().type === 'OPERATOR' && this.current().value === '^') {
      this.consume();
      const exponent = this.parseUnary(depth + 1);
      this.countNode(depth);
      return { type: 'BinaryOp', op: '^', left: base, right: exponent };
    }
    return base;
  }

  // primary := NUMBER | CONSTANT | VARIABLE | FUNC '(' expr ')' | '(' expr ')'
  private parsePrimary(depth: number): AstNode {
    const tok = this.current();

    if (tok.type === 'NUMBER') {
      this.consume();
      this.countNode(depth);
      return {
        type: 'NumberLiteral',
        value: Number(tok.value),
        raw: tok.value,
      };
    }

    if (tok.type === 'LPAREN') {
      this.consume();
      if (this.current().type === 'RPAREN') {
        throw new ParseAbort({
          code: 'EMPTY_PARENS',
          message: 'Empty parentheses "()" are not allowed.',
          position: this.current().position,
        });
      }
      const inner = this.parseExpression(depth + 1);
      if (this.current().type !== 'RPAREN') {
        throw new ParseAbort({
          code: 'MISSING_PAREN',
          message: 'Missing closing parenthesis ")".',
          position: this.current().position,
        });
      }
      this.consume();
      return inner;
    }

    if (tok.type === 'IDENTIFIER') {
      const lower = tok.value.toLowerCase();

      if (FORBIDDEN_IDENTIFIERS.has(lower)) {
        throw new ParseAbort({
          code: 'FORBIDDEN_IDENTIFIER',
          message: `Identifier "${tok.value}" is forbidden for security reasons.`,
          position: tok.position,
          token: tok.value,
        });
      }

      // Function call
      if (ALLOWED_FUNCTIONS.has(lower as AllowedFunction)) {
        const fnName = lower as AllowedFunction;
        this.consume();
        if (this.current().type !== 'LPAREN') {
          throw new ParseAbort({
            code: 'FUNCTION_NEEDS_PARENS',
            message: `Function "${fnName}" must be followed by parentheses, e.g. ${fnName}(x).`,
            position: this.current().position,
            token: tok.value,
          });
        }
        this.consume(); // '('
        if (this.current().type === 'RPAREN') {
          throw new ParseAbort({
            code: 'EMPTY_PARENS',
            message: `Function "${fnName}" requires an argument.`,
            position: this.current().position,
            token: fnName,
          });
        }
        const argument = this.parseExpression(depth + 1);
        if (this.current().type !== 'RPAREN') {
          throw new ParseAbort({
            code: 'MISSING_PAREN',
            message: `Missing closing parenthesis ")" for function "${fnName}".`,
            position: this.current().position,
            token: fnName,
          });
        }
        this.consume(); // ')'
        this.functionsUsed.add(fnName);
        this.countNode(depth);
        return { type: 'FunctionCall', name: fnName, argument };
      }

      // Constant
      if (ALLOWED_CONSTANTS.has(lower as AllowedConstant)) {
        this.consume();
        this.countNode(depth);
        return { type: 'Constant', name: lower as AllowedConstant };
      }

      // Allowed variable
      if (this.allowedVars.has(lower)) {
        this.consume();
        this.variablesUsed.add(lower);
        this.countNode(depth);
        return { type: 'Variable', name: lower };
      }

      // Function call syntax with unknown name
      if (this.tokens[this.pos + 1]?.type === 'LPAREN') {
        throw new ParseAbort({
          code: 'UNKNOWN_FUNCTION',
          message: `Function "${tok.value}" is not in the allow-list.`,
          position: tok.position,
          token: tok.value,
        });
      }

      throw new ParseAbort({
        code: 'UNKNOWN_IDENTIFIER',
        message: `Unknown identifier "${tok.value}". Allowed variables: ${Array.from(this.allowedVars).join(', ') || 'none'}.`,
        position: tok.position,
        token: tok.value,
      });
    }

    throw new ParseAbort({
      code: 'UNEXPECTED_TOKEN',
      message:
        tok.type === 'EOF'
          ? 'Unexpected end of expression.'
          : `Unexpected token "${tok.value}".`,
      position: tok.position,
      token: tok.value,
    });
  }
}

function insertImplicitMultiplication(
  tokens: Token[],
  allowedVariables: readonly string[],
): Token[] {
  const allowedVarSet = new Set(allowedVariables.map((v) => v.toLowerCase()));
  const out: Token[] = [];

  const isValueIdentifier = (tok: Token): boolean => {
    if (tok.type !== 'IDENTIFIER') return false;
    const lower = tok.value.toLowerCase();
    return (
      allowedVarSet.has(lower) ||
      ALLOWED_CONSTANTS.has(lower as AllowedConstant)
    );
  };

  const canStartFactor = (tok: Token): boolean => {
    if (tok.type === 'NUMBER' || tok.type === 'LPAREN') return true;
    if (tok.type === 'IDENTIFIER') {
      const lower = tok.value.toLowerCase();
      return (
        allowedVarSet.has(lower) ||
        ALLOWED_CONSTANTS.has(lower as AllowedConstant) ||
        ALLOWED_FUNCTIONS.has(lower as AllowedFunction)
      );
    }
    return false;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const curr = tokens[i];
    if (out.length > 0 && curr.type !== 'EOF') {
      const prev = out[out.length - 1];
      const prevEndsFactor =
        prev.type === 'NUMBER' ||
        prev.type === 'RPAREN' ||
        isValueIdentifier(prev);

      if (prevEndsFactor && canStartFactor(curr)) {
        out.push({ type: 'OPERATOR', value: '*', position: curr.position });
      }
    }
    out.push(curr);
  }

  return out;
}

export function parseExpression(
  rawInput: string,
  options: ParseOptions = {},
): ParseResult {
  const allowedVariables = options.allowedVariables ?? ['x'];
  const tokResult = tokenize(rawInput);

  if (!tokResult.ok) {
    return { ok: false, error: tokResult.error };
  }

  const normalizedTokens = insertImplicitMultiplication(
    tokResult.tokens,
    allowedVariables,
  );

  try {
    const parser = new RecursiveDescentParser(normalizedTokens, allowedVariables);
    const parsed = parser.parse();
    return {
      ok: true,
      ast: parsed.ast,
      tokens: normalizedTokens.filter((t) => t.type !== 'EOF'),
      latex: astToLatex(parsed.ast),
      nodeCount: parsed.nodeCount,
      depth: parsed.depth,
      variablesUsed: parsed.variablesUsed,
      functionsUsed: parsed.functionsUsed,
    };
  } catch (err) {
    if (err instanceof ParseAbort) {
      return {
        ok: false,
        error: err.detail,
        tokens: tokResult.tokens.filter((t) => t.type !== 'EOF'),
      };
    }
    return {
      ok: false,
      error: {
        code: 'UNEXPECTED_TOKEN',
        message: err instanceof Error ? err.message : 'Unable to parse expression.',
      },
    };
  }
}
