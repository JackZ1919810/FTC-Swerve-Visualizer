/*
 * Field maps. Each season is one file that calls SV.fields.register({...}); docs/ADDING-A-FIELD.md explains how to
 * add the next one.
 *
 * All positions are inches from the field center: +X toward the audience, +Y away from the red wall (toward blue).
 * Describe the red half and mark it `pair: true`; the blue half is made from it.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { mirrorPoint, mirrorPose, extents } = SV.geometry;

  const list = [];

  const swap = (color) => (color === 'red' ? 'blue' : color === 'blue' ? 'red' : color);

  function mirrorShape(shape, how) {
    const copy = { ...shape, color: swap(shape.color) };
    if (shape.type === 'rect') {
      const [ax, ay] = mirrorPoint([shape.x0, shape.y0], how);
      const [bx, by] = mirrorPoint([shape.x1, shape.y1], how);
      Object.assign(copy, { x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) });
    } else if (shape.points) {
      copy.points = shape.points.map((p) => mirrorPoint(p, how));
    } else {
      [copy.x, copy.y] = mirrorPoint([shape.x, shape.y], how);
      if (shape.dir) copy.dir = mirrorPoint(shape.dir, how);
    }
    return copy;
  }

  /** Adds the other alliance's copy of everything marked `pair`. */
  const withPairs = (items, how) => (items || []).flatMap((s) => (s.pair ? [s, mirrorShape(s, how)] : [s]));

  function register(field) {
    const mirror = field.mirror || 'rotate';
    list.push({
      size: 144,
      autoSeconds: 30,
      season: '',
      walls: {},
      starts: [],
      rules: null,
      ...field,
      mirror,
      shapes: withPairs(field.shapes, mirror),
      labels: withPairs(field.labels, mirror),
      obstacles: withPairs(field.obstacles, mirror),
      zones: withPairs(field.zones, mirror),
    });
    if (field.current) SV.fields.defaultId = field.id;
  }

  const has = (id) => list.some((f) => f.id === id);
  const get = (id) => list.find((f) => f.id === id) || list.find((f) => f.id === SV.fields.defaultId) || list[0];

  /**
   * Robot pose for a start preset. Presets describe the red start: the wall the robot touches ('+x', '-x', '+y',
   * '-y'), its position along that wall and its heading. The robot's own size sets the distance from the wall.
   */
  function startPose(field, preset, alliance, robot) {
    const half = field.size / 2;
    const reach = extents(preset.heading, robot.length, robot.width);
    const sign = preset.wall[0] === '-' ? -1 : 1;
    const pose = preset.wall[1] === 'x'
      ? { x: sign * (half - reach.x), y: preset.along, heading: preset.heading }
      : { x: preset.along, y: sign * (half - reach.y), heading: preset.heading };
    const placed = alliance === 'red' ? pose : mirrorPose(pose, field.mirror);
    return { x: SV.util.round(placed.x, 3), y: SV.util.round(placed.y, 3), heading: placed.heading };
  }

  SV.fields = { list, register, has, get, startPose, defaultId: null };
})(typeof window !== 'undefined' ? window : globalThis);
