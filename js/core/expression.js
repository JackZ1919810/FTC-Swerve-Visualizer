/*
 * Evaluates small arithmetic: "72 - 6.25" typed into a number field, or the right side of a Java constant such as
 * "Math.toRadians(3.0)" or "2 * WHEEL_RADIUS". No eval(): only numbers, + - * /, parentheses, known names and a few
 * Math functions.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};

  const FUNCTIONS = {
    'Math.toRadians': (d) => d * Math.PI / 180,
    'Math.toDegrees': (r) => r * 180 / Math.PI,
    'Math.sqrt': Math.sqrt,
    'Math.abs': Math.abs,
    'Math.hypot': Math.hypot,
    'Math.min': Math.min,
    'Math.max': Math.max,
  };
  const TOKEN = /\s*(?:(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)[dDfFL]?|([A-Za-z_][\w.]*)|([-+*/(),]))/y;

  /** Splits the text into numbers, names and signs. null if it holds anything else. */
  function tokens(text) {
    const out = [];
    TOKEN.lastIndex = 0;
    const end = text.trimEnd().length;
    while (TOKEN.lastIndex < end) {
      const match = TOKEN.exec(text);
      if (!match) return null;
      if (match[1] !== undefined) out.push(Number(match[1]));
      else out.push(match[2] !== undefined ? { name: match[2] } : match[3]);
    }
    return out;
  }

  /** The value, or null if the text isn't a complete calculation. `names` maps constants to numbers. */
  function evaluate(text, names) {
    const list = tokens(String(text));
    if (!list || !list.length) return null;
    let at = 0;
    const next = (sign) => (list[at] === sign ? (at += 1, true) : false);
    const fail = () => { throw new SyntaxError('not a number'); };

    function sum() {
      let value = product();
      for (;;) {
        if (next('+')) value += product();
        else if (next('-')) value -= product();
        else return value;
      }
    }

    function product() {
      let value = signed();
      for (;;) {
        if (next('*')) value *= signed();
        else if (next('/')) value /= signed();
        else return value;
      }
    }

    function signed() {
      if (next('-')) return -signed();
      if (next('+')) return signed();
      return atom();
    }

    function atom() {
      const token = list[at];
      if (typeof token === 'number') {
        at += 1;
        return token;
      }
      if (next('(')) {
        const value = sum();
        return next(')') ? value : fail();
      }
      if (!token || !token.name) return fail();
      at += 1;
      if (next('(')) {
        const args = [sum()];
        while (next(',')) args.push(sum());
        const known = Object.prototype.hasOwnProperty.call(FUNCTIONS, token.name);
        return next(')') && known ? FUNCTIONS[token.name](...args) : fail();
      }
      if (token.name === 'Math.PI') return Math.PI;
      const value = names && Object.prototype.hasOwnProperty.call(names, token.name) ? names[token.name] : null;
      return typeof value === 'number' ? value : fail();
    }

    try {
      const value = sum();
      return at === list.length && isFinite(value) ? value : null;
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  }

  SV.expression = { evaluate };
})(typeof window !== 'undefined' ? window : globalThis);
