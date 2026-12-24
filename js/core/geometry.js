/* Shapes on the field, in inches: robot footprints, polygons and whether they touch. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { RAD } = SV.util;

  /** Corners of a robot-sized rectangle: front left, front right, back right, back left. */
  function footprint(x, y, headingDeg, length, width) {
    const c = Math.cos(headingDeg * RAD);
    const s = Math.sin(headingDeg * RAD);
    const hl = length / 2;
    const hw = width / 2;
    return [[hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw]]
      .map(([forward, left]) => [x + forward * c - left * s, y + forward * s + left * c]);
  }

  /** How far a robot reaches from its center along X and Y at this heading. */
  function extents(headingDeg, length, width) {
    const c = Math.abs(Math.cos(headingDeg * RAD));
    const s = Math.abs(Math.sin(headingDeg * RAD));
    return { x: (length * c + width * s) / 2, y: (length * s + width * c) / 2 };
  }

  const rectPoly = (r) => [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];

  function project(poly, nx, ny) {
    let low = Infinity;
    let high = -Infinity;
    for (const [x, y] of poly) {
      const d = x * nx + y * ny;
      if (d < low) low = d;
      if (d > high) high = d;
    }
    return [low, high];
  }

  /**
   * How deep two convex polygons overlap, in inches (0 = they don't touch).
   * Separating axis test: the smallest overlap over all edge normals.
   */
  function overlapDepth(a, b) {
    let depth = Infinity;
    for (const poly of [a, b]) {
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        const ex = q[0] - p[0];
        const ey = q[1] - p[1];
        const len = Math.hypot(ex, ey);
        if (len < 1e-9) continue;
        const [a0, a1] = project(a, -ey / len, ex / len);
        const [b0, b1] = project(b, -ey / len, ex / len);
        const overlap = Math.min(a1, b1) - Math.max(a0, b0);
        if (overlap <= 0) return 0;
        if (overlap < depth) depth = overlap;
      }
    }
    return depth === Infinity ? 0 : depth;
  }

  /** Closest point on a segment: distance and fraction 0..1. */
  function nearestOnSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    return { t, x: ax + dx * t, y: ay + dy * t, distance: Math.hypot(px - ax - dx * t, py - ay - dy * t) };
  }

  /** The other alliance's spot: "rotate" turns 180 deg about the center, "reflect" flips Y. */
  function mirrorPose(pose, how) {
    if (how === 'reflect') return { ...pose, y: -pose.y + 0, heading: SV.util.normDeg(-pose.heading) };
    return { ...pose, x: -pose.x + 0, y: -pose.y + 0, heading: SV.util.normDeg(pose.heading + 180) };
  }

  const mirrorPoint = ([x, y], how) => (how === 'reflect' ? [x, -y] : [-x, -y]);

  SV.geometry = { footprint, extents, rectPoly, overlapDepth, nearestOnSegment, mirrorPose, mirrorPoint };
})(typeof window !== 'undefined' ? window : globalThis);
