/**
 * EVALUADOR MATEMÁTICO SEGURO (SIN EVAL) PARA CONTEO DE INVENTARIOS
 * Soporta:
 * - Decimales con punto o coma (ej. 2.5 o 2,5)
 * - Paréntesis simples y anidados: (3 * 24) + (2 * 12)
 * - Multiplicación implícita con paréntesis: 3(24) -> 72
 * - Jerarquía matemática estricta (PEMDAS): 1° Paréntesis, 2° Multiplicación/División, 3° Suma/Resta
 */
(function (global) {
  'use strict';

  function tokenize(exprStr) {
    const normalized = String(exprStr || '')
      .replace(/,/g, '.')
      .replace(/[×xX]/g, '*')
      .replace(/÷/g, '/')
      .replace(/\s+/g, '');

    const rawTokens = [];
    let i = 0;

    while (i < normalized.length) {
      const ch = normalized[i];

      if ((ch >= '0' && ch <= '9') || ch === '.') {
        let numStr = '';
        let dotCount = 0;
        while (i < normalized.length && ((normalized[i] >= '0' && normalized[i] <= '9') || normalized[i] === '.')) {
          if (normalized[i] === '.') dotCount++;
          if (dotCount > 1) return null;
          numStr += normalized[i];
          i++;
        }
        const val = parseFloat(numStr);
        if (isNaN(val)) return null;
        rawTokens.push({ type: 'NUM', value: val });
        continue;
      }

      if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
        rawTokens.push({ type: 'OP', value: ch });
        i++;
        continue;
      }

      if (ch === '(' || ch === ')') {
        rawTokens.push({ type: 'PAREN', value: ch });
        i++;
        continue;
      }

      // Carácter no permitido
      return null;
    }

    // Insertar multiplicación implícita: ej. "3(24)" -> "3*(24)", "(2+3)(4)" -> "(2+3)*(4)", "(2)5" -> "(2)*5"
    const tokens = [];
    for (let k = 0; k < rawTokens.length; k++) {
      const curr = rawTokens[k];
      if (k > 0) {
        const prev = rawTokens[k - 1];
        const needImplicitMult =
          (prev.type === 'NUM' && curr.type === 'PAREN' && curr.value === '(') ||
          (prev.type === 'PAREN' && prev.value === ')' && curr.type === 'PAREN' && curr.value === '(') ||
          (prev.type === 'PAREN' && prev.value === ')' && curr.type === 'NUM');
        if (needImplicitMult) {
          tokens.push({ type: 'OP', value: '*' });
        }
      }
      tokens.push(curr);
    }

    return tokens;
  }

  /**
   * Parser recursivo descendente:
   * Expr   := Term (( '+' | '-' ) Term)*
   * Term   := Factor (( '*' | '/' ) Factor)*
   * Factor := ('+' | '-') Factor | '(' Expr ')' | NUM
   */
  function evaluateExpression(rawInput) {
    const str = String(rawInput === null || rawInput === undefined ? '' : rawInput).trim();
    if (!str) {
      return { ok: false, empty: true, value: null, isFormula: false };
    }

    const isFormula = /[+\-*/×xX÷()]/.test(str);
    const tokens = tokenize(str);
    if (!tokens || tokens.length === 0) {
      return { ok: false, empty: false, value: null, isFormula: isFormula, error: 'Expresión incompleta' };
    }

    let pos = 0;

    function parseExpr() {
      let left = parseTerm();
      while (pos < tokens.length && tokens[pos].type === 'OP' && (tokens[pos].value === '+' || tokens[pos].value === '-')) {
        const op = tokens[pos].value;
        pos++;
        const right = parseTerm();
        left = (op === '+') ? (left + right) : (left - right);
      }
      return left;
    }

    function parseTerm() {
      let left = parseFactor();
      while (pos < tokens.length && tokens[pos].type === 'OP' && (tokens[pos].value === '*' || tokens[pos].value === '/')) {
        const op = tokens[pos].value;
        pos++;
        const right = parseFactor();
        if (op === '/') {
          if (right === 0) throw new Error('División por cero');
          left = left / right;
        } else {
          left = left * right;
        }
      }
      return left;
    }

    function parseFactor() {
      if (pos >= tokens.length) {
        throw new Error('Falta operando');
      }
      const tok = tokens[pos];

      if (tok.type === 'OP' && (tok.value === '+' || tok.value === '-')) {
        pos++;
        const val = parseFactor();
        return tok.value === '-' ? -val : val;
      }

      if (tok.type === 'PAREN' && tok.value === '(') {
        pos++;
        const inner = parseExpr();
        if (pos >= tokens.length || tokens[pos].type !== 'PAREN' || tokens[pos].value !== ')') {
          throw new Error('Paréntesis sin cerrar');
        }
        pos++;
        return inner;
      }

      if (tok.type === 'NUM') {
        pos++;
        return tok.value;
      }

      throw new Error('Sintaxis inválida');
    }

    try {
      const rawVal = parseExpr();
      if (pos !== tokens.length || !isFinite(rawVal)) {
        return { ok: false, empty: false, value: null, isFormula: isFormula, error: 'Expresión inválida' };
      }
      const rounded = Math.round(rawVal * 1000) / 1000;
      if (rounded < 0) {
        return { ok: false, empty: false, value: rounded, isFormula: isFormula, error: 'Cantidad negativa' };
      }
      return {
        ok: true,
        empty: false,
        value: rounded,
        isFormula: isFormula
      };
    } catch (err) {
      return {
        ok: false,
        empty: false,
        value: null,
        isFormula: isFormula,
        error: err.message || 'Expresión incompleta'
      };
    }
  }

  global.MathCalc = {
    evaluate: evaluateExpression
  };
})(typeof window !== 'undefined' ? window : globalThis);
