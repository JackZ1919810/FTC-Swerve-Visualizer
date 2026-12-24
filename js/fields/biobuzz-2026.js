/*
 * FTC 2026-27 BIOBUZZ. From the Competition Manual TU14: sections 9.3 to 9.8 (field), 10.3 (setup), 11 (G304, G402).
 * The manual's own tolerance is about 1 in; sizes without a printed dimension are measured from its figures.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};

  const HALF = 72;
  const HIVE_Y = 12.75;        // HIVE center to center 25.5 in
  const FRAME_X = 19.5;        // frame depth 38.95 in
  const FRAME_Y = 24.73;       // frame width 49.46 in
  const FLOWER_DEPTH = 4.8;    // from the wall into the field
  const FLOWER_HALF = 3;       // half its width along the wall

  /** A CELL seen from above: house shape with its point at `tip`, moving toward `back`. */
  const cell = (tip, back, y) => {
    const dir = Math.sign(back - tip);
    return [[tip, y], [tip + 3 * dir, y + 10.7], [back, y + 10.7], [back, y - 10.7], [tip + 3 * dir, y - 10.7]];
  };
  const chevron = (tip, y) => [[tip + 3.2, y - 10.7], [tip, y], [tip + 3.2, y + 10.7]];

  const rowOfFour = (x, firstY) => [0, 1, 2, 3].map((i) => (
    { type: 'circle', x, y: firstY + 2.8 * i, r: 1.4, style: 'pollen', layer: 'object', pair: true }));

  const nectar = [-3.6, 0, 3.6].map((d) => (
    { type: 'circle', x: 9.6, y: -HIVE_Y - 5 + d, r: 1.8, style: 'nectar', color: 'red', layer: 'over', pair: true }));

  /** On the rear wall and the red wall; the other two are their turned copies. */
  const flowers = [
    { x: -HALF + 2.4, y: -24, box: { x0: -HALF, x1: -HALF + FLOWER_DEPTH, y0: -24 - FLOWER_HALF, y1: -24 + FLOWER_HALF } },
    { x: 24, y: -HALF + 2.4, box: { x0: 24 - FLOWER_HALF, x1: 24 + FLOWER_HALF, y0: -HALF, y1: -HALF + FLOWER_DEPTH } },
  ];

  SV.fields.register({
    id: 'biobuzz-2026',
    name: 'BIOBUZZ',
    season: '2026-27',
    current: true,
    size: 2 * HALF,
    autoSeconds: 30,
    mirror: 'rotate',          // blue = red turned 180 deg about the center
    walls: { '+x': 'Audience', '-x': 'Rear wall', '-y': 'Red alliance', '+y': 'Blue alliance' },

    shapes: [
      // tape
      { type: 'rect', x0: -48.5, x1: 48.5, y0: -HALF - 7, y1: -HALF - 1.6, style: 'area', color: 'red', layer: 'floor', pair: true },
      { type: 'rect', x0: -47.5, x1: -24.5, y0: -HALF, y1: -61, style: 'zone', color: 'red', layer: 'floor', pair: true },
      { type: 'poly', open: true, points: [[-47, -HALF], [-47, -61.5], [-25, -61.5], [-25, -HALF]], style: 'tape', color: 'red', layer: 'floor', pair: true },
      { type: 'rect', x0: HALF - 2.2, x1: HALF - 0.2, y0: -HALF + 0.5, y1: -48.5, style: 'garden', color: 'red', layer: 'floor', pair: true },
      ...rowOfFour(HALF - 1.4, -HALF + 1.4),

      // FLOWERs with 4 POLLEN each
      ...flowers.flatMap(({ x, y, box }) => [
        { type: 'rect', ...box, r: 1.2, style: 'flower', layer: 'object', pair: true },
        { type: 'circle', x, y, r: 2, style: 'flower-hole', layer: 'object', pair: true },
        { type: 'circle', x, y, r: 1.4, style: 'pollen', layer: 'object', pair: true },
      ]),

      // HIVE frame: only the two side frames stand on the floor
      { type: 'rect', x0: -FRAME_X, x1: FRAME_X, y0: -FRAME_Y, y1: -FRAME_Y + 2, r: 0.4, style: 'metal', layer: 'object', pair: true },
      { type: 'poly', open: true, points: [[-FRAME_X, -FRAME_Y + 1], [0, -13.7], [FRAME_X, -FRAME_Y + 1]], style: 'leg', layer: 'over', pair: true },
      { type: 'rect', x0: -1, x1: 1, y0: -13.7, y1: 13.7, style: 'beam', layer: 'over' },

      // CELLs at the start of the match: the one that points at a FLOWER is down, the other holds 3 NECTAR
      { type: 'poly', points: cell(-25.4, -7.8, -HIVE_Y), style: 'cell', color: 'red', layer: 'over', pair: true },
      { type: 'poly', open: true, points: chevron(-15.4, -HIVE_Y), style: 'cell-line', color: 'red', layer: 'over', pair: true },
      { type: 'poly', points: cell(1.7, 19.8, -HIVE_Y), style: 'cell', color: 'red', layer: 'over', pair: true },
      { type: 'poly', open: true, points: chevron(11.8, -HIVE_Y), style: 'cell-line', color: 'red', layer: 'over', pair: true },
      ...nectar,
    ],

    /** `dir` is the way the text runs away from its point, so it never covers what it names. */
    labels: [
      { x: -36, y: -59.5, dir: [0, 1], text: 'Loading zone', color: 'red', pair: true },
      { x: 68.5, y: -60, dir: [-1, 0], text: 'Garden', color: 'red', pair: true },
      { x: -66, y: -24, dir: [1, 0], text: 'Flower', pair: true },
      { x: 24, y: -66, dir: [0, 1], text: 'Flower', pair: true },
    ],

    /** What a robot can drive into. The CELLs hang at least 30.6 in up, so driving below them is fine. */
    obstacles: [
      { type: 'rect', name: 'HIVE frame', x0: -FRAME_X, x1: FRAME_X, y0: -FRAME_Y, y1: -FRAME_Y + 2, pair: true },
      ...flowers.map(({ box }) => ({ type: 'rect', name: 'FLOWER', ...box, pair: true })),
    ],

    zones: [
      { type: 'rect', name: 'LOADING ZONE', x0: -48, x1: -24, y0: -HALF, y1: -61, color: 'red', pair: true },
    ],

    /** Red starts. The robot's size sets the distance from the wall. */
    starts: [
      { name: 'Audience wall, in line with the HIVE', wall: '+x', along: -12.5, heading: -90 },
      { name: 'Rear wall, between the FLOWER and the corner', wall: '-x', along: -40, heading: 180 },
      { name: 'Red wall, middle', wall: '-y', along: 0, heading: 90 },
    ],

    rules: {
      sides: { axis: 'y', red: -1 },        // red's side is Y < 0
      ownSide: 'G304.A',
      touchWall: 'G304.C',
      startClearOf: [
        { obstacle: 'FLOWER', rule: 'G304.D' },
        { zone: 'LOADING ZONE', rule: 'G304.E' },
      ],
      startSize: { max: 18, rule: 'G304.F, R102' },
      crossing: {
        rule: 'G402',
        text: 'The manual calls driving to the other side in AUTO risky: disrupting the other alliance there is a major foul.',
      },
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
