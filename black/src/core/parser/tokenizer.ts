import { PARSER_LIMITS, type ParserError, type Token } from './types.ts';

export type TokenizeResult =
  | { ok: true; tokens: Token[] }
  | { ok: false; error: ParserError };

const OPERATORS = new Set(['+', '-', '*', '/', '^']);

const SUPERSCRIPT_MAP: Readonly<Record<string, string>> = {
  '⁰': '^0',
  '¹': '^1',
  '²': '^2',
  '³': '^3',
  '⁴': '^4',
  '⁵': '^5',
  '⁶': '^6',
  '⁷': '^7',
  '⁸': '^8',
  '⁹': '^9',
};

function normalizeShorthand(raw: string): string {
  let s = raw.trim();

  // Allow pasting "f(x) = ...", "g(t) = ...", "y = ..." into the integrand input
  const prefixMatch = s.match(/^(?:[a-zA-Z]\s*\(\s*[a-zA-Z]\s*\)|[a-zA-Z])\s*=\s*(.+)$/);
  if (prefixMatch && !prefixMatch[1].includes('=')) {
    s = prefixMatch[1].trim();
  }

  // Comma decimal separator between digits (e.g. 0,5 -> 0.5)
  s = s.replace(/(\d),(\d)/g, '$1.$2');

  // Python-style power operator ** -> ^
  s = s.replace(/\*\*/g, '^');

  // Square root symbol: √(expr) -> sqrt(expr), √token -> sqrt(token)
  s = s.replace(/√\s*\(/g, 'sqrt(');
  s = s.replace(/√\s*([a-zA-Z0-9_.π]+)/g, 'sqrt($1)');

  // Unicode superscripts (e.g. x² -> x^2, x³ -> x^3)
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (seq) => {
    const digits = seq
      .split('')
      .map((c) => SUPERSCRIPT_MAP[c]?.slice(1) ?? '')
      .join('');
    return `^${digits}`;
  });

  return s;
}

export function tokenize(rawInput: string): TokenizeResult {
  const trimmed = rawInput.trim();

  if (trimmed.length === 0) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_EXPRESSION',
        message: 'Expression cannot be empty.',
        position: 0,
      },
    };
  }

  if (trimmed.length > PARSER_LIMITS.MAX_EXPR_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'EXPRESSION_TOO_LONG',
        message: `Expression exceeds maximum length of ${PARSER_LIMITS.MAX_EXPR_LENGTH} characters.`,
        position: PARSER_LIMITS.MAX_EXPR_LENGTH,
      },
    };
  }

  const input = normalizeShorthand(trimmed);
  if (input.length > PARSER_LIMITS.MAX_EXPR_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'EXPRESSION_TOO_LONG',
        message: `Expression exceeds maximum length of ${PARSER_LIMITS.MAX_EXPR_LENGTH} characters.`,
        position: PARSER_LIMITS.MAX_EXPR_LENGTH,
      },
    };
  }

  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    // Skip whitespace
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Unicode math symbols normalization (safe subset)
    if (ch === 'π') {
      tokens.push({ type: 'IDENTIFIER', value: 'pi', position: i });
      i += 1;
      continue;
    }
    if (ch === '−' || ch === '–') {
      tokens.push({ type: 'OPERATOR', value: '-', position: i });
      i += 1;
      continue;
    }
    if (ch === '×' || ch === '·') {
      tokens.push({ type: 'OPERATOR', value: '*', position: i });
      i += 1;
      continue;
    }
    if (ch === '÷') {
      tokens.push({ type: 'OPERATOR', value: '/', position: i });
      i += 1;
      continue;
    }

    // Parentheses
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', position: i });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', position: i });
      i += 1;
      continue;
    }

    // Operators
    if (OPERATORS.has(ch)) {
      tokens.push({ type: 'OPERATOR', value: ch, position: i });
      i += 1;
      continue;
    }

    // Numbers (integers, decimals, scientific notation like 1e-5)
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < input.length && /[0-9]/.test(input[i + 1]))) {
      const start = i;
      let hasDot = false;
      let hasDigits = false;

      while (i < input.length && (/[0-9]/.test(input[i]) || input[i] === '.')) {
        if (input[i] === '.') {
          if (hasDot) {
            return {
              ok: false,
              error: {
                code: 'INVALID_NUMBER',
                message: 'Invalid numeric literal with multiple decimal points.',
                position: i,
                token: input.slice(start, i + 1),
              },
            };
          }
          hasDot = true;
        } else {
          hasDigits = true;
        }
        i += 1;
      }

      if (!hasDigits) {
        return {
          ok: false,
          error: {
            code: 'INVALID_NUMBER',
            message: 'Invalid numeric literal.',
            position: start,
            token: input.slice(start, i),
          },
        };
      }

      // Optional scientific exponent part (only if followed by optional sign and digit)
      if (i < input.length && (input[i] === 'e' || input[i] === 'E')) {
        let expLookahead = i + 1;
        if (expLookahead < input.length && (input[expLookahead] === '+' || input[expLookahead] === '-')) {
          expLookahead += 1;
        }
        if (expLookahead < input.length && /[0-9]/.test(input[expLookahead])) {
          i = expLookahead;
          while (i < input.length && /[0-9]/.test(input[i])) {
            i += 1;
          }
        }
      }

      const raw = input.slice(start, i);
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_NUMBER',
            message: `Numeric literal "${raw}" is not finite.`,
            position: start,
            token: raw,
          },
        };
      }

      tokens.push({ type: 'NUMBER', value: raw, position: start });
      continue;
    }

    // Identifiers (letters, digits, underscore, starting with letter or underscore)
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) {
        i += 1;
      }
      const value = input.slice(start, i);
      tokens.push({ type: 'IDENTIFIER', value, position: start });
      continue;
    }

    return {
      ok: false,
      error: {
        code: 'INVALID_CHARACTER',
        message: `Unexpected character "${ch}".`,
        position: i,
        token: ch,
      },
    };
  }

  tokens.push({ type: 'EOF', value: '', position: input.length });
  return { ok: true, tokens };
}
