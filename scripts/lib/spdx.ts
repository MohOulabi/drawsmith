/* A small SPDX licence expression parser: identifiers, `+`, `WITH`, `AND`,
   `OR` and parentheses. AND binds tighter than OR, as the SPDX spec says. */

export type Expression =
  | { kind: 'licence'; id: string; exception?: string }
  | { kind: 'and' | 'or'; left: Expression; right: Expression };

export function parseSpdx(text: string): Expression {
  const tokens = text.match(/\(|\)|[^\s()]+/g) ?? [];
  let position = 0;

  function peek(): string | undefined {
    return tokens[position];
  }
  function next(): string {
    const token = tokens[position++];
    if (token === undefined) throw new Error('unexpected end of expression');
    return token;
  }
  function isKeyword(token: string | undefined, keyword: string): boolean {
    return token?.toUpperCase() === keyword;
  }

  function atom(): Expression {
    const token = next();
    if (token === '(') {
      const inner = or();
      if (next() !== ')') throw new Error('expected )');
      return inner;
    }
    if (
      token === ')' ||
      ['AND', 'OR', 'WITH'].includes(token.toUpperCase()) ||
      !/^[A-Za-z0-9.+:-]+$/.test(token)
    ) {
      throw new Error(`unexpected "${token}"`);
    }
    if (isKeyword(peek(), 'WITH')) {
      next();
      return { kind: 'licence', id: token, exception: next() };
    }
    return { kind: 'licence', id: token };
  }
  function and(): Expression {
    let left = atom();
    while (isKeyword(peek(), 'AND')) {
      next();
      left = { kind: 'and', left, right: atom() };
    }
    return left;
  }
  function or(): Expression {
    let left = and();
    while (isKeyword(peek(), 'OR')) {
      next();
      left = { kind: 'or', left, right: and() };
    }
    return left;
  }

  if (tokens.length === 0) throw new Error('empty expression');
  const expression = or();
  if (position !== tokens.length) {
    throw new Error(`unexpected "${tokens[position]}"`);
  }
  return expression;
}

export function licenceIds(expression: Expression): string[] {
  return expression.kind === 'licence'
    ? [expression.id]
    : [...licenceIds(expression.left), ...licenceIds(expression.right)];
}
