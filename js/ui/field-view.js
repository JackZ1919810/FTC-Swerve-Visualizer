/*
 * The field in the middle: draws the map, the paths and the robot, and edits them with the mouse.
 *
 * Two coordinate systems: "field" is inches with +Y to the left of +X (like the robot code), "view" is the picture on
 * the screen, also in inches but with y pointing down. toView() converts either way.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { h, render, cx } = SV.vdom;
  const { button, icon } = SV.widgets;
  const { RAD, clamp, round, normDeg, num, fixed } = SV.util;
  const { footprint, extents, nearestOnSegment } = SV.geometry;
  const { store } = SV;
  const { state } = store;

  const MARGIN = 9;            // inches around the field, enough for the alliance areas
  const MAX_ZOOM = 8;
  const DRAG_START = 5;        // px before a press becomes a drag
  const HEADING_SNAP = 15;     // deg
  const SNAPS = [0, 0.5, 1, 2, 6];

  let frame;                   // element that holds everything
  let svg;
  const layer = {};            // named groups inside the svg
  const view = { x: 0, y: 0, zoom: 1, unit: 1, width: 1, height: 1 };   // center (view inches), inches per px
  let pointer = null;          // where the mouse is: {x, y, clientX, clientY, free}
  let drag = null;
  let draft = null;            // id of the path being drawn
  let ruler = null;            // {from: [x, y], to: [x, y]}
  let lastPress = { time: 0, clientX: 0, clientY: 0 };

  // ----- coordinates -----

  const TURNS = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };

  /** field -> view, and view -> field: turning and flipping twice gives the same point again. */
  function toView(x, y) {
    const [c, s] = TURNS[state.settings.rotation] || TURNS[90];
    return [x * c + y * s, x * s - y * c];
  }

  function toField(clientX, clientY) {
    const box = svg.getBoundingClientRect();
    const vx = view.x + (clientX - box.left - box.width / 2) * view.unit;
    const vy = view.y + (clientY - box.top - box.height / 2) * view.unit;
    return toView(vx, vy);
  }

  const field = () => SV.fields.get(state.project.field);
  const linePath = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${num(x, 2)} ${num(y, 2)}`).join('');
  const polygonPath = (points) => `${linePath(points)}Z`;

  // ----- zoom and pan -----

  function layoutView() {
    const box = svg.getBoundingClientRect();
    view.width = Math.max(1, box.width);
    view.height = Math.max(1, box.height);
    const full = field().size + 2 * MARGIN;
    view.unit = full / Math.min(view.width, view.height) / view.zoom;
    const room = (px) => Math.max(0, full / 2 - px * view.unit / 2);
    view.x = clamp(view.x, -room(view.width), room(view.width));
    view.y = clamp(view.y, -room(view.height), room(view.height));
    const w = view.width * view.unit;
    const hgt = view.height * view.unit;
    svg.setAttribute('viewBox', `${view.x - w / 2} ${view.y - hgt / 2} ${w} ${hgt}`);
  }

  function zoomAt(factor, clientX, clientY) {
    const box = svg.getBoundingClientRect();
    const dx = (clientX === undefined ? 0 : clientX - box.left - box.width / 2);
    const dy = (clientY === undefined ? 0 : clientY - box.top - box.height / 2);
    const before = view.unit;
    view.zoom = clamp(view.zoom * factor, 1, MAX_ZOOM);
    view.unit = (field().size + 2 * MARGIN) / Math.min(view.width, view.height) / view.zoom;
    view.x += dx * (before - view.unit);
    view.y += dy * (before - view.unit);
    redraw();
  }

  function fit() {
    Object.assign(view, { x: 0, y: 0, zoom: 1 });
    redraw();
  }

  // ----- the map -----

  function shapeNode(shape) {
    const look = cx('shape', shape.style, shape.color);
    if (shape.type === 'rect') {
      return h('rect', { class: look, x: shape.x0, y: shape.y0, width: shape.x1 - shape.x0, height: shape.y1 - shape.y0, rx: shape.r });
    }
    if (shape.type === 'circle') return h('circle', { class: look, cx: shape.x, cy: shape.y, r: shape.r });
    return h('path', { class: look, d: shape.open ? linePath(shape.points) : polygonPath(shape.points) });
  }

  function gridLines(size, step) {
    const half = size / 2;
    let d = '';
    for (let v = -half + step; v < half - 0.01; v += step) d += `M${v} ${-half}V${half}M${-half} ${v}H${half}`;
    return d;
  }

  function drawMap() {
    const f = field();
    const half = f.size / 2;
    const { rotation, grid, labels, obstacles } = state.settings;
    for (const name of ['floor', 'world', 'robot', 'over', 'aim']) layer[name].setAttribute('transform', `rotate(${rotation}) scale(1 -1)`);

    const picture = f.custom && state.project.customField;
    render(layer.picture, picture && h('image', {
      href: picture.image, x: -half, y: -half, width: f.size, height: f.size, preserveAspectRatio: 'none',
      transform: `rotate(${rotation - 90 + 90 * picture.turns})`,
    }));
    const on = (name) => f.shapes.filter((s) => (s.layer || 'floor') === name).map(shapeNode);
    render(layer.floor,
      !picture && h('rect', { class: 'field-floor', x: -half, y: -half, width: f.size, height: f.size }),
      !picture && h('path', { class: 'tile-seams', d: gridLines(f.size, 24) }),
      grid && h('path', { class: 'fine-grid', d: gridLines(f.size, 6) }),
      grid && h('path', { class: 'center-lines', d: `M${-half} 0H${half}M0 ${-half}V${half}` }),
      on('floor'), on('object'),
      obstacles && f.obstacles.map((o) => h('path', { class: 'obstacle', d: polygonPath(o.points || SV.geometry.rectPoly(o)) })),
      h('rect', { class: 'field-wall', x: -half - 0.6, y: -half - 0.6, width: f.size + 1.2, height: f.size + 1.2 }));
    render(layer.over, on('over'));

    const px = view.unit;
    const wallLabel = (side) => {
      const at = half + 4.4;
      const [vx, vy] = toView(...{ '+x': [at, 0], '-x': [-at, 0], '+y': [0, at], '-y': [0, -at] }[side]);
      const sideways = Math.abs(vx) > Math.abs(vy);
      return h('text', {
        class: cx('wall-label', /red/i.test(f.walls[side]) && 'red', /blue/i.test(f.walls[side]) && 'blue'),
        'font-size': 11 * px, transform: `translate(${vx} ${vy})${sideways ? ` rotate(${vx < 0 ? -90 : 90})` : ''}`,
      }, f.walls[side]);
    };
    render(layer.labels, Object.keys(f.walls).map(wallLabel),
      labels && f.labels.map((l) => {
        const [vx, vy] = toView(l.x, l.y);
        const [dx, dy] = toView(...(l.dir || [0, 0]));
        const anchor = dx > 0.5 ? 'start' : dx < -0.5 ? 'end' : 'middle';
        return h('text', { class: cx('map-label', l.color), 'font-size': 10 * px, x: vx, y: vy + dy * 7 * px, style: { 'text-anchor': anchor } }, l.text);
      }));
  }

  // ----- plans, simulated paths, handles -----

  const isSelected = (step) => state.selection.type === 'step' && state.selection.stepId === step.id;

  const cache = { sim: null, lines: null, sweep: null };

  /** Parts of the simulated drive as one line per step: {stepIndex: 'M0 0L...'}. */
  function traceLines() {
    if (cache.sim !== state.sim) Object.assign(cache, { sim: state.sim, lines: null, sweep: null });
    if (cache.lines) return cache.lines;
    const { trace } = state.sim;
    const lines = {};
    let lastX = NaN;
    let lastY = NaN;
    let lastStep = -2;
    for (let i = 0; i < trace.length; i++) {
      const x = trace.x[i];
      const y = trace.y[i];
      const step = trace.step[i];
      if (step !== lastStep) {
        if (lines[lastStep]) lines[lastStep].push([x, y]);
        lines[step] = lines[step] || [];
      } else if (Math.hypot(x - lastX, y - lastY) < 0.4) {
        continue;
      }
      lines[step].push([x, y]);
      lastX = x;
      lastY = y;
      lastStep = step;
    }
    cache.lines = {};
    for (const step in lines) if (lines[step].length > 1) cache.lines[step] = linePath(lines[step]);
    return cache.lines;
  }

  /** Every place the robot covers, as one outline. */
  function sweepPath() {
    if (cache.sweep) return cache.sweep;
    const { trace } = state.sim;
    const { length, width } = state.project.robot;
    let d = '';
    let last = null;
    for (let i = 0; i < trace.length; i++) {
      const at = [trace.x[i], trace.y[i], trace.heading[i] / RAD];
      if (last && Math.hypot(at[0] - last[0], at[1] - last[1]) < 1.2 && Math.abs(at[2] - last[2]) < 5) continue;
      d += polygonPath(footprint(at[0], at[1], at[2], length, width));
      last = at;
    }
    cache.sweep = d;
    return d;
  }

  function drawPaths() {
    const { project, sim, settings, selection } = state;
    const { robot, steps } = project;
    const px = view.unit;
    const traces = traceLines();
    const drives = steps.map((step, index) => ({ step, index })).filter(({ step }) => step.type === 'drive')
      .sort((a, b) => isSelected(a.step) - isSelected(b.step));   // selected on top

    const plan = ({ step, index }) => {
      const from = SV.project.poseBefore(project, index);
      return linePath([from, ...step.points].map((p) => [p.x, p.y]));
    };
    const outline = (p, look) => h('path', { class: cx('outline', look), d: polygonPath(footprint(p.x, p.y, p.heading, robot.length, robot.width)) });

    render(layer.world,
      settings.sweep && h('path', { class: 'sweep', d: sweepPath() }),
      settings.plan && drives.map((d) => h('path', {
        key: `plan-${d.step.id}`, class: cx('plan', d.step.controller, isSelected(d.step) && 'selected'), d: plan(d), stroke: d.step.color,
        'stroke-width': 1.5 * px, 'stroke-dasharray': d.step.controller === 'pid' ? `${5 * px} ${4 * px}` : null,
      })),
      drives.map((d) => traces[d.index] && h('path', {
        key: `trace-${d.step.id}`, class: cx('trace', isSelected(d.step) && 'selected'), d: traces[d.index], stroke: d.step.color,
        'stroke-width': (isSelected(d.step) ? 3.5 : 2.5) * px,
      })),
      drives.map((d) => h('path', {
        key: `hit-${d.step.id}`, class: 'hit-line', 'data-hit': 'step', 'data-step': d.step.id,
        d: plan(d) + (traces[d.index] || ''), 'stroke-width': 14 * px,
      })),
      drives.filter((d) => isSelected(d.step)).map((d) => d.step.points.map((p, i) => (
        (i === d.step.points.length - 1 || p.id === selection.pointId) && outline(p, p.id === selection.pointId ? 'selected' : '')))),
      selection.type === 'start' && outline(project.start, 'selected'),
      previewShapes(outline));

    render(layer.handles,
      state.checks.filter((c) => c.mark && c.time !== null).map((c) => {
        const at = SV.simulator.sampleAt(sim.trace, c.time);
        const [vx, vy] = toView(at.x, at.y);
        return h('g', { class: cx('mark', c.level), transform: `translate(${vx} ${vy}) scale(${px})` },
          h('title', null, c.text), h('path', { d: 'M0 -9 9 7H-9Z' }), h('path', { class: 'mark-sign', d: 'M0 -3.5V1.5M0 4.2V4.3' }));
      }),
      startHandle(),
      drives.map(({ step }) => step.points.map((p, i) => pointHandle(step, p, i))),
      previewHandles());
  }

  function headingHandle(p, color, hit) {
    const px = view.unit;
    const reach = state.project.robot.length / 2 + 14 * px;
    const [ax, ay] = toView(p.x, p.y);
    const [bx, by] = toView(p.x + reach * Math.cos(p.heading * RAD), p.y + reach * Math.sin(p.heading * RAD));
    return h('g', { class: 'heading', style: { color } },
      h('path', { d: linePath([[ax, ay], [bx, by]]), 'stroke-width': 1.5 * px }),
      h('circle', { cx: bx, cy: by, r: 5 * px, 'stroke-width': 1.5 * px }),
      h('circle', { class: 'grab', cx: bx, cy: by, r: 12 * px, 'data-hit': 'heading', ...hit }, h('title', null, 'Drag to turn')));
  }

  function startHandle() {
    const { start } = state.project;
    const px = view.unit;
    const [vx, vy] = toView(start.x, start.y);
    const selected = state.selection.type === 'start';
    return h('g', { key: 'start', class: cx('handle', 'start', selected && 'selected') },
      (selected || !state.project.steps.length) && headingHandle(start, 'var(--field-ink)', { 'data-of': 'start' }),
      h('rect', { x: vx - 7 * px, y: vy - 7 * px, width: 14 * px, height: 14 * px, rx: 4 * px, 'stroke-width': 1.5 * px }),
      h('text', { x: vx, y: vy, 'font-size': 9.5 * px }, 'S'),
      h('circle', { class: 'grab', cx: vx, cy: vy, r: 13 * px, 'data-hit': 'start' }, h('title', null, 'Start pose')));
  }

  function pointHandle(step, p, i) {
    const px = view.unit;
    const [vx, vy] = toView(p.x, p.y);
    const selected = isSelected(step);
    const active = selected && state.selection.pointId === p.id;
    const r = selected ? 8 : 5;
    return h('g', { key: p.id, class: cx('handle', 'point', selected && 'selected', active && 'active'), style: { color: step.color } },
      selected && headingHandle(p, step.color, { 'data-step': step.id, 'data-point': p.id }),
      h('circle', { cx: vx, cy: vy, r: r * px, 'stroke-width': (active ? 2.5 : 1.5) * px }),
      selected && h('text', { x: vx, y: vy, 'font-size': 9.5 * px }, String(i + 1)),
      h('circle', { class: 'grab', cx: vx, cy: vy, r: 13 * px, 'data-hit': 'point', 'data-step': step.id, 'data-point': p.id },
        h('title', null, step.points.length > 1 ? `${step.name}, waypoint ${i + 1}` : step.name)));
  }

  // ----- previews while drawing and measuring -----

  /** Where the next click puts a point. */
  function nextPoint() {
    if (!pointer || drag || (state.tool !== 'path' && state.tool !== 'pid')) return null;
    const from = previousPose();
    return { from, ...place(pointer.x, pointer.y, from.heading, pointer.free), heading: from.heading };
  }

  /** The pose new points continue from. */
  function previousPose() {
    const step = draft && state.project.steps.find((s) => s.id === draft);
    return step ? step.points[step.points.length - 1] : SV.project.poseBefore(state.project, insertIndex());
  }

  function previewShapes(outline) {
    const next = nextPoint();
    if (!next) return null;
    const px = view.unit;
    return [
      h('path', { class: 'preview-line', d: linePath([[next.from.x, next.from.y], [next.x, next.y]]), 'stroke-width': 1.5 * px, 'stroke-dasharray': `${4 * px} ${4 * px}` }),
      outline(next, 'preview'),
    ];
  }

  function previewHandles() {
    if (!ruler) return null;
    const px = view.unit;
    const [ax, ay] = toView(...ruler.from);
    const [bx, by] = toView(...ruler.to);
    return h('g', { class: 'ruler' },
      h('path', { d: linePath([[ax, ay], [bx, by]]), 'stroke-width': 1.5 * px }),
      h('circle', { cx: ax, cy: ay, r: 3.5 * px }), h('circle', { cx: bx, cy: by, r: 3.5 * px }));
  }

  // ----- the robot -----

  const robotParts = { group: null, wheels: [], arrows: [] };
  const WHEEL = { length: 3, width: 1.3 };
  const ARROW_SCALE = 4;       // inches of arrow per m/s

  function drawRobot() {
    const { robot } = state.project;
    const l = robot.length;
    const w = robot.width;
    const px = view.unit;
    const wheels = SV.robotCode.moduleLocations({ wheelBase: robot.wheelBase, trackWidth: robot.trackWidth });
    render(layer.robot, h('g', { class: 'robot', ref: (el) => { robotParts.group = el; } },
      h('rect', { class: 'robot-body', x: -l / 2, y: -w / 2, width: l, height: w, rx: 1.4, 'stroke-width': 1.5 * px }),
      h('path', { class: 'robot-front', d: `M${l / 2 - 2.6} ${-w * 0.17}L${l / 2 - 0.7} 0L${l / 2 - 2.6} ${w * 0.17}`, 'stroke-width': 2.2 * px }),
      wheels.map(([x, y], i) => h('g', { transform: `translate(${x} ${y})` },
        h('g', { ref: (el) => { robotParts.wheels[i] = el; } },
          h('rect', { class: 'wheel', x: -WHEEL.length / 2, y: -WHEEL.width / 2, width: WHEEL.length, height: WHEEL.width, rx: 0.4 }),
          h('path', { class: 'wheel-arrow', d: 'M0 0H0', 'stroke-width': 2 * px, ref: (el) => { robotParts.arrows[i] = el; } })))),
      h('circle', { class: 'robot-center', r: 2 * px })));
    moveRobot(SV.playback.time());
  }

  /** Called on every frame while playing, so it only touches what moves. */
  function moveRobot(seconds) {
    if (!robotParts.group || !state.sim) return;
    const at = SV.simulator.sampleAt(state.sim.trace, seconds);
    robotParts.group.setAttribute('transform', `translate(${at.x.toFixed(3)} ${at.y.toFixed(3)}) rotate(${at.heading.toFixed(2)})`);
    at.modules.forEach((m, i) => {
      robotParts.wheels[i].setAttribute('transform', `rotate(${m.angle.toFixed(1)})`);
      robotParts.arrows[i].setAttribute('d', `M0 0H${(m.speed * ARROW_SCALE).toFixed(2)}`);
    });
    const px = view.unit;
    const aim = state.settings.lookahead && isFinite(at.targetX);
    render(layer.aim, aim && [
      h('path', { class: 'aim-line', d: linePath([[at.x, at.y], [at.targetX, at.targetY]]), 'stroke-width': 1.5 * px }),
      h('circle', { class: cx('aim-point', at.final && 'final'), cx: at.targetX, cy: at.targetY, r: 4 * px, 'stroke-width': 1.5 * px }),
    ]);
  }

  // ----- placing things -----

  /** Snaps to the grid and to the walls, and keeps the whole robot inside. Alt (free) turns snapping off. */
  function place(x, y, heading, free) {
    const { robot } = state.project;
    const { snap } = state.settings;
    const reach = extents(heading, robot.length, robot.width);
    const half = field().size / 2;
    const one = (value, own) => {
      const wall = half - own;
      if (!free && Math.abs(value) > wall - Math.max(0.75, snap / 2)) return round(Math.sign(value) * wall, 3);
      const snapped = free || !snap ? round(value, 2) : Math.round(value / snap) * snap;
      return round(clamp(snapped, -wall, wall), 3);
    };
    return { x: one(x, reach.x), y: one(y, reach.y) };
  }

  function insertIndex() {
    const { selection, project } = state;
    if (selection.type === 'start') return 0;
    const at = selection.type === 'step' ? store.stepIndex(selection.stepId) : -1;
    return at < 0 ? project.steps.length : at + 1;
  }

  /** Adds a step after the selected one and selects it. */
  function insertStep(step) {
    const at = insertIndex();
    store.change('place', (p) => { p.steps.splice(at, 0, step); });
    store.select({ type: 'step', stepId: step.id });
    return step;
  }

  function addPoint(controller) {
    const from = previousPose();
    const at = place(pointer.x, pointer.y, from.heading, pointer.free);
    const point = SV.project.makePoint(at.x, at.y, from.heading);
    if (controller === 'pursuit' && draft) {
      const id = draft;
      store.change('place', (p) => { p.steps.find((s) => s.id === id).points.push(point); });
    } else {
      const step = SV.project.makeDrive(state.project, controller, [point]);
      insertStep(step);
      if (controller === 'pursuit') draft = step.id;
    }
    store.select({ type: 'step', stepId: draft || state.selection.stepId, pointId: point.id });
    return { stepId: state.selection.stepId, pointId: point.id };
  }

  function finishDrawing() {
    const had = draft !== null;
    draft = null;
    if (state.tool !== 'select') store.setTool('select');
    else redraw();
    return had;
  }

  // ----- the mouse -----

  function readPointer(event) {
    const [x, y] = toField(event.clientX, event.clientY);
    return { x, y, clientX: event.clientX, clientY: event.clientY, free: event.altKey };
  }

  function findPose(project, target) {
    if (target.start) return project.start;
    const step = project.steps.find((s) => s.id === target.stepId);
    return step && step.points.find((p) => p.id === target.pointId);
  }

  function onPointerDown(event) {
    if (event.button === 2) return;
    pointer = readPointer(event);
    SV.menu.close();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    svg.setPointerCapture(event.pointerId);
    store.dragStart();

    const again = event.timeStamp - lastPress.time < 400
      && Math.hypot(event.clientX - lastPress.clientX, event.clientY - lastPress.clientY) < 8;
    lastPress = { time: event.timeStamp, clientX: event.clientX, clientY: event.clientY };

    if (event.button === 1) {
      drag = { kind: 'pan', x: view.x, y: view.y };
    } else if (state.tool === 'path' && again && draft) {
      finishDrawing();       // double click
    } else if (state.tool === 'path' || state.tool === 'pid') {
      const target = addPoint(state.tool === 'pid' ? 'pid' : 'pursuit');
      drag = { kind: 'heading', target, placing: true, merge: 'place' };
    } else if (state.tool === 'ruler') {
      const from = rulerPoint();
      ruler = { from, to: from };
      drag = { kind: 'ruler' };
    } else {
      pressOn(event.target.closest('[data-hit]'), again);
    }
    if (drag) Object.assign(drag, { clientX: event.clientX, clientY: event.clientY, moved: false });
    redraw();
  }

  function pressOn(hit, again) {
    const kind = hit && hit.dataset.hit;
    if (kind === 'heading') {
      const target = hit.dataset.of === 'start' ? { start: true } : { stepId: hit.dataset.step, pointId: hit.dataset.point };
      if (!target.start) store.select({ type: 'step', ...target });
      drag = { kind: 'heading', target, merge: 'turn' };
    } else if (kind === 'point' || kind === 'start') {
      const target = kind === 'start' ? { start: true } : { stepId: hit.dataset.step, pointId: hit.dataset.point };
      store.select(target.start ? { type: 'start' } : { type: 'step', ...target });
      const pose = findPose(state.project, target);
      drag = { kind: 'move', target, merge: 'move', dx: pose.x - pointer.x, dy: pose.y - pointer.y, fromX: pose.x, fromY: pose.y };
    } else if (kind === 'step') {
      store.select({ type: 'step', stepId: hit.dataset.step });
      drag = again && insertOnLine(hit.dataset.step) || { kind: 'pan', x: view.x, y: view.y };
    } else {
      drag = { kind: 'pan', x: view.x, y: view.y, empty: true };
    }
  }

  /** Double click on a pure pursuit path: a new waypoint there, ready to be dragged. */
  function insertOnLine(stepId) {
    const index = store.stepIndex(stepId);
    const step = state.project.steps[index];
    if (step.controller !== 'pursuit') return null;
    const line = [SV.project.poseBefore(state.project, index), ...step.points];
    let best = null;
    for (let i = 0; i + 1 < line.length; i++) {
      const near = nearestOnSegment(pointer.x, pointer.y, line[i].x, line[i].y, line[i + 1].x, line[i + 1].y);
      if (!best || near.distance < best.distance) best = { ...near, i };
    }
    const from = line[best.i];
    const change = normDeg(line[best.i + 1].heading - from.heading);
    const point = SV.project.makePoint(best.x, best.y, round(from.heading + change * best.t, 0));
    store.change('move', (p) => { p.steps[index].points.splice(best.i, 0, point); });
    const target = { stepId, pointId: point.id };
    store.select({ type: 'step', ...target });
    return { kind: 'move', target, merge: 'move', dx: 0, dy: 0, fromX: point.x, fromY: point.y };
  }

  function onPointerMove(event) {
    pointer = readPointer(event);
    if (drag) {
      if (!drag.moved && Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) >= DRAG_START) drag.moved = true;
      if (drag.moved) dragTo(event);
    }
    if (drag || state.tool === 'path' || state.tool === 'pid') redraw();
    else drawReadout();
  }

  function dragTo(event) {
    if (drag.kind === 'pan') {
      view.x = drag.x - (event.clientX - drag.clientX) * view.unit;
      view.y = drag.y - (event.clientY - drag.clientY) * view.unit;
    } else if (drag.kind === 'ruler') {
      ruler.to = rulerPoint();
    } else if (drag.kind === 'move') {
      let x = pointer.x + drag.dx;
      let y = pointer.y + drag.dy;
      if (event.shiftKey) {          // only along one axis
        if (Math.abs(x - drag.fromX) > Math.abs(y - drag.fromY)) y = drag.fromY;
        else x = drag.fromX;
      }
      store.change(drag.merge, (p) => {
        const pose = findPose(p, drag.target);
        if (pose) Object.assign(pose, place(x, y, pose.heading, pointer.free));
      });
    } else if (drag.kind === 'heading') {
      store.change(drag.merge, (p) => {
        const pose = findPose(p, drag.target);
        if (!pose) return;
        const angle = Math.atan2(pointer.y - pose.y, pointer.x - pose.x) / RAD;
        pose.heading = normDeg(pointer.free ? round(angle, 0) : Math.round(angle / HEADING_SNAP) * HEADING_SNAP);
        Object.assign(pose, place(pose.x, pose.y, pose.heading, true));   // corners may reach further now
      });
    }
  }

  function onPointerUp() {
    store.dragEnd();
    if (!drag) return;
    if (drag.kind === 'pan' && drag.empty && !drag.moved) store.select(null);
    const placedPid = drag.placing && state.tool === 'pid';
    drag = null;
    if (placedPid) store.setTool('select');
    redraw();
  }

  function rulerPoint() {
    const { snap } = state.settings;
    const one = (v) => (pointer.free || !snap ? round(v, 1) : Math.round(v / snap) * snap);
    return [one(pointer.x), one(pointer.y)];
  }

  /** Menu entries for a right-clicked waypoint. */
  function waypointMenu(hit) {
    if (!hit || hit.dataset.hit === 'start') return [];
    const step = state.project.steps[store.stepIndex(hit.dataset.step)];
    const pointId = hit.dataset.point;
    store.select({ type: 'step', stepId: step.id, pointId });
    if (step.points.length === 1) return [];
    const last = step.points[step.points.length - 1].id === pointId;
    return [
      !last && { icon: 'path', label: 'Start a new path here', onclick: () => SV.inspector.splitPath(step, pointId) },
      { icon: 'trash', label: 'Delete this waypoint', onclick: () => SV.inspector.removePoint(step, pointId) },
      null,
    ].filter((entry) => entry !== false);
  }

  function onContextMenu(event) {
    event.preventDefault();
    pointer = readPointer(event);
    const hit = event.target.closest('[data-hit=point], [data-hit=start]');
    const pose = hit && findPose(state.project, hit.dataset.hit === 'start' ? { start: true } : { stepId: hit.dataset.step, pointId: hit.dataset.point });
    const from = pose || previousPose();        // the heading to use
    const at = pose || place(pointer.x, pointer.y, from.heading, pointer.free);
    const { free } = pointer;
    const startHere = () => {
      store.change(null, (p) => Object.assign(p.start, place(at.x, at.y, p.start.heading, free)));
      store.select({ type: 'start' });
    };
    const add = (controller) => insertStep(SV.project.makeDrive(state.project, controller, [SV.project.makePoint(at.x, at.y, from.heading)]));
    SV.menu.open(event.clientX, event.clientY, [
      ...waypointMenu(hit),
      { icon: 'path', label: 'Drive here with Pure Pursuit', onclick: () => add('pursuit') },
      { icon: 'target', label: 'Drive here with PID to Position', onclick: () => add('pid') },
      { icon: 'flag', label: 'Start here', onclick: startHere },
      null,
      { icon: 'copy', label: 'Copy as Pose2d', hint: `${num(at.x, 2)}, ${num(at.y, 2)}`, onclick: () => SV.menu.copy(`Pose2d.fromInches(${num(at.x, 3)}, ${num(at.y, 3)}, Rotation2d.fromDegrees(${num(from.heading, 2)}))`) },
    ]);
  }

  // ----- keyboard, called by app.js -----

  /** Arrow keys move the selected point the way they point on the screen. */
  function nudge(dx, dy, amount) {
    const target = selectedTarget();
    if (!target) return false;
    const [fx, fy] = toView(dx * amount, dy * amount);
    store.change('nudge', (p) => {
      const pose = findPose(p, target);
      pose.x = round(pose.x + fx, 3);
      pose.y = round(pose.y + fy, 3);
    });
    return true;
  }

  function turn(degrees) {
    const target = selectedTarget();
    if (!target) return false;
    store.change('turn-key', (p) => {
      const pose = findPose(p, target);
      pose.heading = normDeg(pose.heading + degrees);
    });
    return true;
  }

  /** The selected pose. A step without a selected waypoint means its last one. */
  function selectedTarget() {
    const { selection } = state;
    if (selection.type === 'start') return { start: true };
    const step = store.selectedStep();
    if (!step || !step.points) return null;
    return { stepId: step.id, pointId: selection.pointId || step.points[step.points.length - 1].id };
  }

  // ----- controls on top of the field -----

  const TOOLS = [
    { id: 'select', icon: 'cursor', title: 'Select and move (V)' },
    { id: 'path', icon: 'path', title: 'Draw a Pure Pursuit path (P)' },
    { id: 'pid', icon: 'target', title: 'Add a PID to Position move (T)' },
    { id: 'ruler', icon: 'ruler', title: 'Measure (R)' },
  ];

  const HINTS = {
    path: 'Click to add waypoints, drag to turn. Enter finishes.',
    pid: 'Click the target, drag to turn.',
    ruler: 'Drag to measure.',
  };

  function drawControls() {
    const { settings, tool } = state;
    const flag = (key, label) => ({ label, checked: settings[key], onclick: () => store.set({ [key]: !settings[key] }) });
    const under = (e) => {
      const box = e.currentTarget.getBoundingClientRect();
      return [box.right, box.bottom + 6];
    };
    render(frame.querySelector('.tools'), TOOLS.map((t) => button({
      icon: t.icon, title: t.title, class: cx(tool === t.id && 'active'), 'aria-pressed': String(tool === t.id), onclick: () => chooseTool(t.id),
    })));
    render(frame.querySelector('.view-tools'),
      button({
        icon: 'eye', title: 'What to show', onclick: (e) => SV.menu.open(...under(e), () => [
          flag('plan', 'Planned lines'), flag('lookahead', 'Lookahead point'), flag('sweep', 'Space the robot covers'),
          null, flag('labels', 'Field labels'), flag('obstacles', 'Obstacles'), flag('grid', '6 in grid'),
        ], { right: true, keep: true }),
      }),
      button({
        icon: 'magnet', title: settings.snap ? `Snap: ${num(settings.snap)} in (hold Alt to turn off)` : 'Snap is off', class: cx(settings.snap && 'on'),
        onclick: (e) => SV.menu.open(...under(e), SNAPS.map((s) => ({
          label: s ? `Snap to ${num(s)} in` : 'No snapping', checked: settings.snap === s, onclick: () => store.set({ snap: s }),
        })), { right: true }),
      }),
      button({ icon: 'rotate', title: 'Turn the view', onclick: () => { store.set({ rotation: (settings.rotation + 270) % 360 }); } }),
      button({ icon: 'plus', title: 'Zoom in (+)', onclick: () => zoomAt(1.4) }),
      button({ icon: 'minus', title: 'Zoom out (−)', disabled: view.zoom <= 1, onclick: () => zoomAt(1 / 1.4) }),
      button({ icon: 'fit', title: 'Whole field (0)', disabled: view.zoom <= 1, onclick: fit }));
    render(frame.querySelector('.field-hint'), HINTS[tool] && h('span', null, HINTS[tool]));
    drawReadout();
  }

  function drawReadout() {
    let text = null;
    if (ruler && state.tool === 'ruler') {
      const dx = ruler.to[0] - ruler.from[0];
      const dy = ruler.to[1] - ruler.from[1];
      const length = Math.hypot(dx, dy);
      text = [h('b', null, `${fixed(length, 1)} in`), `ΔX ${fixed(dx, 1)}`, `ΔY ${fixed(dy, 1)}`, length > 0 && `${fixed(Math.atan2(dy, dx) / RAD, 0)}°`];
    } else if (pointer) {
      const next = nextPoint();
      const at = next || pointer;
      text = [`X ${fixed(at.x, 1)}`, `Y ${fixed(at.y, 1)}`];
    }
    render(frame.querySelector('.field-readout'), text && text.filter(Boolean).map((t) => h('span', null, t)));

    // which way +X and +Y point in this view
    const arrow = (x, y, name) => {
      const [vx, vy] = toView(x, y);
      return [
        h('path', { d: `M0 0L${vx * 17} ${vy * 17}M${vx * 17 - vx * 4 - vy * 3} ${vy * 17 - vy * 4 + vx * 3}L${vx * 17} ${vy * 17}L${vx * 17 - vx * 4 + vy * 3} ${vy * 17 - vy * 4 - vx * 3}` }),
        h('text', { x: vx * 24, y: vy * 24 }, name),
      ];
    };
    render(frame.querySelector('.axes'), arrow(1, 0, 'X'), arrow(0, 1, 'Y'));
  }

  function chooseTool(tool) {
    draft = null;
    ruler = null;
    if (tool === 'path' && state.selection.type === 'step') store.select({ type: 'step', stepId: state.selection.stepId });
    store.setTool(tool);
  }

  // ----- drawing on demand -----

  let queued = false;

  /** Redraws what the mouse changes: view, paths, handles, controls. */
  function redraw() {
    if (queued) return;
    queued = true;
    const run = () => {
      queued = false;
      if (!state.sim) return;
      const { unit } = view;
      layoutView();
      if (unit !== view.unit) {
        drawMap();
        drawRobot();
      }
      drawPaths();
      drawControls();
    };
    if (document.hidden) setTimeout(run, 0);
    else requestAnimationFrame(run);
  }

  function onStateChange(_, what) {
    if (draft && !state.project.steps.some((s) => s.id === draft)) draft = null;
    if (what.tool && state.tool !== 'ruler') ruler = null;
    if (what.tool && state.tool === 'select') draft = null;
    frame.dataset.tool = state.tool;
    layoutView();
    if (what.project || what.settings) drawMap();
    drawPaths();
    if (what.project || what.settings) drawRobot();
    drawControls();
  }

  function mount(element) {
    frame = element;
    render(frame,
      h('svg', {
        class: 'field-svg', role: 'img', 'aria-label': 'Field map with the paths of this auto',
        ref: (el) => { svg = el; },
        onpointerdown: onPointerDown, onpointermove: onPointerMove, onpointerup: onPointerUp, onpointercancel: onPointerUp,
        onpointerleave: () => {
          if (drag) return;
          pointer = null;
          redraw();
        },
        oncontextmenu: onContextMenu,
      }, ['picture', 'floor', 'world', 'robot', 'over', 'aim', 'labels', 'handles'].map((name) => (
        h('g', { class: `layer-${name}`, ref: (el) => { layer[name] = el; } })))),
      h('div', { class: 'float tools', role: 'toolbar', 'aria-label': 'Tools' }),
      h('div', { class: 'float view-tools', role: 'toolbar', 'aria-label': 'View' }),
      h('div', { class: 'field-hint', 'aria-live': 'polite' }),
      h('svg', { class: 'axes', viewBox: '-32 -32 64 64', 'aria-hidden': 'true' }),
      h('div', { class: 'field-readout' }));
    svg.addEventListener('wheel', (event) => {
      event.preventDefault();
      zoomAt(Math.exp(-clamp(event.deltaY, -60, 60) * (event.ctrlKey ? 0.012 : 0.004)), event.clientX, event.clientY);
    }, { passive: false });
    new ResizeObserver(redraw).observe(svg);
    store.subscribe(onStateChange);
    SV.playback.onTick(moveRobot);
  }

  SV.fieldView = { mount, redraw, zoomAt, fit, chooseTool, finishDrawing, insertStep, insertIndex, nudge, turn, place };
})(typeof window !== 'undefined' ? window : globalThis);
