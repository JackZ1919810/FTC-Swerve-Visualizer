/*
 * Small helpers shared by every file. Nothing here touches the page, so the tests can load it too.
 *
 * Every script adds its part to one global, SV. There is no build step and there are no modules on purpose:
 * index.html also works when it is opened straight from a folder, without a server or internet.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};

  const IN = 0.0254;               // meters per inch, exact (Pose2d.METERS_PER_INCH)
  const RAD = Math.PI / 180;

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const lerp = (a, b, t) => a + (b - a) * t;

  /** Rounds to `digits` decimals. Never returns -0. */
  function round(value, digits) {
    const k = Math.pow(10, digits || 0);
    return Math.round(value * k) / k + 0;
  }

  /** Degrees in (-180, 180]. */
  function normDeg(degrees) {
    let d = degrees % 360;
    if (d > 180) d -= 360;
    else if (d <= -180) d += 360;
    return d + 0;
  }

  /** Shortest text for a number: 12.50 -> "12.5", 4 -> "4". */
  function num(value, digits) {
    return String(round(value, digits === undefined ? 3 : digits));
  }

  /** Fixed decimals without a negative zero. */
  function fixed(value, digits) {
    const text = value.toFixed(digits);
    return Number(text) === 0 ? (0).toFixed(digits) : text;
  }

  let counter = 0;
  function uid(prefix) {
    counter += 1;
    return prefix + counter.toString(36) + Math.random().toString(36).slice(2, 7);
  }

  const clone = (value) => JSON.parse(JSON.stringify(value));

  /** Finite number, or the fallback. Accepts numeric text. */
  function finite(value, fallback) {
    const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    return typeof n === 'number' && isFinite(n) ? n : fallback;
  }

  SV.util = { IN, RAD, clamp, lerp, round, normDeg, num, fixed, uid, clone, finite };
})(typeof window !== 'undefined' ? window : globalThis);
