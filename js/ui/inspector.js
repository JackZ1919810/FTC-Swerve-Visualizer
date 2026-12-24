/* The right panel: everything about what is selected. Nothing selected = the project itself. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { h, render, cx } = SV.vdom;
  const { icon, button, segmented, toggle, selectField, numberField, textField, section, row, levelIcon } = SV.widgets;
  const { IN, RAD, clamp, fixed, num, normDeg, round, uid, clone } = SV.util;
  const { store } = SV;
  const { state } = store;

  let frame;

  // ----- editing helpers -----

  /** Edits the step with this id. `field` names the undo step, so typing in one field stays one step. */
  const edit = (step, field, fn) => store.change(field && `${step.id}/${field}`, (p) => fn(p.steps.find((s) => s.id === step.id), p));

  function removeStep(step) {
    const index = store.stepIndex(step.id);
    store.change(null, (p) => { p.steps.splice(index, 1); });
    const next = state.project.steps[Math.min(index, state.project.steps.length - 1)];
    store.select(next ? { type: 'step', stepId: next.id } : null);
    SV.menu.toast(`Deleted “${step.name}”`, { undo: true });
  }

  /** New ids for a copied step, so that selecting and dragging know which one is meant. */
  function withNewIds(step) {
    const copy = clone(step);
    copy.id = uid('s');
    const ids = {};
    for (const p of copy.points || []) {
      const id = uid('p');
      ids[p.id] = id;
      p.id = id;
    }
    for (const a of copy.actions || []) {
      a.id = uid('a');
      a.pointId = ids[a.pointId] || null;
    }
    return copy;
  }

  function duplicateStep(step) {
    const copy = withNewIds(step);
    const index = store.stepIndex(step.id);
    store.change(null, (p) => { p.steps.splice(index + 1, 0, copy); });
    store.select({ type: 'step', stepId: copy.id });
  }

  /** PIDToPosition has one target, so a path with several waypoints becomes one move per waypoint. */
  function setController(step, controller) {
    const index = store.stepIndex(step.id);
    if (controller === 'pursuit' || step.points.length === 1) {
      edit(step, null, (s) => { s.controller = controller; });
      return;
    }
    const moves = step.points.map((point, i) => ({
      ...withNewIds({ ...step, controller: 'pid', points: [point], actions: i === 0 ? step.actions : [] }),
      name: `${step.name}.${i + 1}`,
    }));
    store.change(null, (p) => { p.steps.splice(index, 1, ...moves); });
    store.select({ type: 'step', stepId: moves[0].id });
    SV.menu.toast(`Split into ${moves.length} moves, one per waypoint`, { undo: true });
  }

  /** A path of its own for everything after this waypoint. */
  function splitPath(step, pointId) {
    let id = null;
    store.change(null, (p) => { id = SV.project.splitPath(p, step.id, pointId); });
    store.select({ type: 'step', stepId: id });
    SV.menu.toast('Split into 2 paths', { undo: true });
  }

  // ----- pieces -----

  function stepHeader(step, iconName) {
    return h('header', { class: 'inspector-head', style: { '--color': step.color || 'var(--ink-3)' } },
      step.color ? h('button', {
        type: 'button', class: 'swatch', title: 'Color', 'aria-label': 'Color', onclick: (e) => {
          const box = e.currentTarget.getBoundingClientRect();
          SV.menu.colors(box.left, box.bottom + 6, step.color, (color) => edit(step, null, (s) => { s.color = color; }));
        },
      }, icon(iconName)) : h('span', { class: 'swatch' }, icon(iconName)),
      textField({ value: step.name, label: 'Name', onChange: (v) => edit(step, 'name', (s) => { s.name = v; }), class: 'title' }),
      button({ icon: 'copy', title: 'Duplicate (⌘D)', onclick: () => duplicateStep(step) }),
      button({ icon: 'trash', title: 'Delete (⌫)', onclick: () => removeStep(step) }));
  }

  const heading = (value, onChange, label) => numberField({ value, onChange, digits: 2, step: 5, wrap: (v) => round(normDeg(v), 2), label });

  /** The table of X, Y and heading. rows = [{key, name, pose, set, selected, onfocus, remove}] */
  function poseTable(rows) {
    return h('div', { class: cx('pose-table', rows.some((r) => r.remove) && 'removable') },
      h('div', { class: 'pose-head' }, h('span'), h('span', null, 'X in'), h('span', null, 'Y in'), h('span', null, 'Heading °'), h('span')),
      rows.map((r) => h('div', { key: r.key, class: cx('pose-row', r.selected && 'selected'), onfocusin: r.onfocus },
        h('span', { class: 'pose-name' }, r.name),
        numberField({ value: r.pose.x, min: -200, max: 200, step: 0.5, label: `${r.name} X`, onChange: (v) => r.set('x', v) }),
        numberField({ value: r.pose.y, min: -200, max: 200, step: 0.5, label: `${r.name} Y`, onChange: (v) => r.set('y', v) }),
        heading(r.pose.heading, (v) => r.set('heading', v), `${r.name} heading`),
        r.remove ? button({ icon: 'close', title: `Remove waypoint ${r.name}`, onclick: r.remove }) : h('span'))));
  }

  const stat = (label, value, note, look) => h('div', { class: cx('stat', look) }, h('dt', null, label), h('dd', null, value, note && h('small', null, note)));

  function resultSection(step) {
    const record = state.sim.steps[store.stepIndex(step.id)];
    if (record.start === null) return section('Simulation', null, h('p', { class: 'note' }, 'The auto never gets here: a step before this one doesn’t finish.'));
    const took = (record.end === null ? state.sim.duration : record.end) - record.start;
    const lines = [stat('Takes', `${fixed(took, 2)} s`, record.stuck ? 'and never finishes' : record.timedOut ? 'cut by the timeout' : null, record.stuck || record.timedOut ? 'bad' : null)];
    if (step.type === 'drive') {
      lines.push(
        stat('Ends off target by', `${fixed(record.error, 2)} in`, `${fixed(record.headingError, 1)}°`),
        stat('Top speed', `${fixed(record.topSpeed, 2)} m/s`, `${Math.round(record.topSpeed / IN)} in/s`),
        stat('Drives', `${fixed(record.distance, 1)} in`));
    }
    return section('Simulation', null, h('dl', { class: 'stats' }, lines));
  }

  // ----- drive steps -----

  function pointRows(step) {
    return step.points.map((p, i) => ({
      key: p.id,
      name: step.points.length > 1 ? String(i + 1) : 'To',
      pose: p,
      selected: state.selection.pointId === p.id,
      onfocus: () => store.select({ type: 'step', stepId: step.id, pointId: p.id }),
      set: (field, v) => edit(step, `${p.id}/${field}`, (s) => { s.points.find((x) => x.id === p.id)[field] = v; }),
      remove: step.points.length > 1 ? () => removePoint(step, p.id) : null,
    }));
  }

  function removePoint(step, pointId) {
    edit(step, null, (s) => {
      s.points = s.points.filter((p) => p.id !== pointId);
      for (const a of s.actions) if (a.pointId === pointId) Object.assign(a, { pointId: null, trigger: 'time' });
    });
  }

  function addPointAfterLast(step) {
    const last = step.points[step.points.length - 1];
    const at = SV.fieldView.place(last.x + (last.x > 0 ? -12 : 12), last.y, last.heading, false);
    const point = SV.project.makePoint(at.x, at.y, last.heading);
    edit(step, null, (s) => { s.points.push(point); });
    store.select({ type: 'step', stepId: step.id, pointId: point.id });
  }

  /** Sets every heading of the step: along its direction of travel plus `extra`, or the pose before it. */
  function setHeadings(step, extra) {
    const from = SV.project.poseBefore(state.project, store.stepIndex(step.id));
    edit(step, null, (s) => {
      let before = from;
      for (const p of s.points) {
        if (extra === null) p.heading = from.heading;
        else if (Math.hypot(p.x - before.x, p.y - before.y) > 0.01) {
          p.heading = round(normDeg(Math.atan2(p.y - before.y, p.x - before.x) / RAD + extra), 1);
        }
        before = p;
      }
    });
  }

  const LIMITS = [
    { key: 'maxSpeed', label: 'Max speed', unit: 'm/s', step: 0.1, inches: 'in/s', title: 'Cruising speed along the path' },
    { key: 'lookahead', label: 'Lookahead', unit: 'm', step: 0.05, inches: 'in', title: 'How far ahead on the path the robot aims. Longer = smoother and cuts corners more' },
    { key: 'maxAccel', label: 'Acceleration', unit: 'm/s²', step: 0.1, title: 'Speeding up and slowing down along the path' },
    { key: 'turnAccel', label: 'Corner acceleration', unit: 'm/s²', step: 0.5, title: 'How hard the robot may change direction. About twice the acceleration or more' },
  ];

  /** The four FollowPath limits. set(key, value) */
  function limitFields(limits, set) {
    return LIMITS.map((l) => h('div', { class: 'row', key: l.key, title: l.title },
      h('span', { class: 'row-label' }, l.label),
      h('div', { class: 'row-fields' },
        h('small', { class: 'converted' }, l.inches ? `${fixed(limits[l.key] / IN, l.inches === 'in' ? 1 : 0)} ${l.inches}` : ''),
        numberField({ value: limits[l.key], min: 0.01, max: 50, step: l.step, unit: l.unit, label: l.label, onChange: (v) => set(l.key, v) }))));
  }

  function speedSection(step) {
    const { robot } = state.project;
    const limits = SV.project.limitsOf(step, robot);
    const options = [...robot.presets.map((p) => p.id), 'DEFAULT', 'CUSTOM'].map((id) => ({
      value: id, label: id === 'DEFAULT' ? 'Robot default (no preset)' : id === 'CUSTOM' ? 'Custom for this path' : `${SV.project.presetName(id)}  (${id})`,
    }));
    const choose = (preset) => edit(step, null, (s) => { s.limits = preset === 'CUSTOM' ? { preset, ...limits } : { preset }; });
    return section('Speed', null,
      selectField({ value: step.limits.preset, options, onChange: choose, label: 'Speed preset', class: 'wide' }),
      limitFields(limits, (key, v) => edit(step, `limits/${key}`, (s) => {
        s.limits = { preset: 'CUSTOM', ...SV.project.limitsOf(s, robot), [key]: v };
      })));
  }

  /** kP, kI, kD and tolerance for driving and turning. set(part, key, value) */
  function gainFields(gains, set) {
    const line = (part, label, unit, scale) => h('div', { class: 'gain-row', key: part }, h('span', null, label),
      ['kP', 'kI', 'kD'].map((k) => numberField({ value: gains[part][k], min: 0, max: 1000, step: k === 'kP' ? 0.5 : 0.05, label: `${label} ${k}`, onChange: (v) => set(part, k, v) })),
      numberField({
        value: gains[part].tolerance * scale, digits: 2, min: 0.01, max: 90, step: part === 'rotation' ? 0.5 : 0.1, unit, label: `${label} tolerance`,
        onChange: (v) => set(part, 'tolerance', v / scale),
      }));
    return h('div', { class: 'gains' },
      h('div', { class: 'gain-row head' }, h('span'), h('span', null, 'kP'), h('span', null, 'kI'), h('span', null, 'kD'), h('span', null, 'Tolerance')),
      line('translation', 'Drive', 'cm', 100), line('rotation', 'Turn', '°', 1));
  }

  function pidSection(step) {
    const { robot } = state.project;
    return section('Controller', null,
      h('p', { class: 'note' }, 'Drives straight to the target as fast as its PID asks, up to the robot’s top speed. Good for short, exact moves.'),
      toggle({
        label: 'Own gains for this move', value: step.gains !== null,
        onChange: (on) => edit(step, null, (s) => { s.gains = on ? clone(robot.gains) : null; }),
      }),
      step.gains && gainFields(step.gains, (part, key, v) => edit(step, `gains/${part}/${key}`, (s) => { s.gains[part][key] = v; })));
  }

  /** Natural time of a step without its timeout, plus some reserve. */
  function suggestTimeout(step) {
    const copy = clone({ ...state.project, customField: null });
    const index = store.stepIndex(step.id);
    copy.steps[index].timeout = null;
    copy.steps.length = index + 1;
    const record = SV.simulator.simulate(copy).steps[index];
    if (record.end === null) {
      SV.menu.toast('This drive never finishes by itself in the simulation, so there is no time to suggest.');
      return;
    }
    const took = record.end - record.start;
    const value = Math.ceil((took + Math.max(0.3, took * 0.2)) * 10 - 1e-6) / 10;
    edit(step, null, (s) => { s.timeout = value; });
    SV.menu.toast(`Takes ${fixed(took, 2)} s in the simulation, so ${fixed(value, 1)} s leaves some reserve.`);
  }

  function timeoutRow(step, suggest) {
    return h('div', { class: 'timeout' },
      toggle({
        label: 'Timeout', hint: '.endAfter()', value: step.timeout !== null,
        onChange: (on) => {
          const record = state.sim.steps[store.stepIndex(step.id)];
          const took = record.end === null ? 2 : record.end - record.start;
          edit(step, null, (s) => { s.timeout = on ? Math.max(0.5, Math.ceil(took * 1.2 * 10) / 10) : null; });
        },
      }),
      step.timeout !== null && numberField({ value: step.timeout, min: 0.05, max: 60, step: 0.1, unit: 's', label: 'Timeout', onChange: (v) => edit(step, 'timeout', (s) => { s.timeout = v; }) }),
      suggest && step.timeout !== null && button({ label: 'Suggest', kind: 'small', title: 'Simulated time without a timeout, plus reserve', onclick: () => suggestTimeout(step) }));
  }

  function sideActionCard(step, action) {
    const set = (field, fn) => edit(step, field && `${action.id}/${field}`, (s) => fn(s.actions.find((a) => a.id === action.id)));
    const near = action.trigger === 'near';
    const start = near ? action.pointId || step.points[step.points.length - 1].id : 'time';
    const options = [{ value: 'time', label: 'After a time' }, ...step.points.map((p, i) => ({
      value: p.id, label: step.points.length > 1 ? `Near waypoint ${i + 1}` : 'Near the target',
    }))];
    return h('div', { class: cx('card', state.selection.actionId === action.id && 'selected'), key: action.id },
      h('div', { class: 'card-head' }, icon('bolt'),
        textField({ value: action.name, label: 'Action name', onChange: (v) => set('name', (a) => { a.name = v; }) }),
        button({ icon: 'close', title: 'Remove', onclick: () => edit(step, null, (s) => { s.actions = s.actions.filter((a) => a.id !== action.id); }) })),
      row('Starts', selectField({
        value: start, options, label: 'When it starts',
        onChange: (v) => set(null, (a) => { Object.assign(a, v === 'time' ? { trigger: 'time', pointId: null } : { trigger: 'near', pointId: v }); }),
      }), near
        ? numberField({ value: action.radius, min: 0.5, max: 72, step: 1, unit: 'in', title: 'Distance from the waypoint that starts it', label: 'Distance', onChange: (v) => set('radius', (a) => { a.radius = v; }) })
        : numberField({ value: action.delay, min: 0, max: 60, step: 0.1, unit: 's', title: 'Time after the drive starts', label: 'Delay', onChange: (v) => set('delay', (a) => { a.delay = v; }) })),
      row('Takes', numberField({ value: action.seconds, min: 0, max: 60, step: 0.1, unit: 's', title: 'Your estimate, used until you fill in the real command', label: 'Duration', onChange: (v) => set('seconds', (a) => { a.seconds = v; }) })));
  }

  function whileDriving(step) {
    const add = () => {
      const action = SV.project.makeSideAction(SV.project.nextName(state.project, 'Action'), 0);
      edit(step, null, (s) => { s.actions.push(action); });
      store.select({ type: 'step', stepId: step.id, actionId: action.id });
    };
    return section('While driving', { tools: button({ icon: 'plus', title: 'Add an action during this drive', onclick: add }) },
      !step.actions.length && h('p', { class: 'note' }, 'Start an intake, spin up a shooter or move an arm during this drive.'),
      step.actions.map((a) => sideActionCard(step, a)),
      step.actions.length > 0 && row('Next step', segmented({
        value: step.endWhen, label: 'When the next step starts',
        options: [
          { value: 'all', label: 'All done', title: 'When the drive and every action have finished' },
          { value: 'drive', label: 'Drive done', title: 'As soon as the drive ends. Actions still running are interrupted' },
        ],
        onChange: (v) => edit(step, null, (s) => { s.endWhen = v; }),
      })));
  }

  function drivePanel(step) {
    const pursuit = step.controller === 'pursuit';
    return [
      stepHeader(step, pursuit ? 'path' : 'target'),
      section(null, null,
        segmented({
          value: step.controller, label: 'Controller', class: 'wide',
          options: [
            { value: 'pursuit', label: 'Pure Pursuit', icon: 'path', title: 'FollowPath: smooth drives through several waypoints' },
            { value: 'pid', label: 'PID to Position', icon: 'target', title: 'PIDToPosition: straight to one target' },
          ],
          onChange: (v) => setController(step, v),
        })),
      section(pursuit ? 'Waypoints' : 'Target', {
        tools: [
          button({
            label: 'Headings', kind: 'small', title: 'Set all headings of this step', onclick: (e) => {
              const box = e.currentTarget.getBoundingClientRect();
              SV.menu.open(box.right, box.bottom + 6, [
                { label: 'Face forward along the path', onclick: () => setHeadings(step, 0) },
                { label: 'Drive backward along the path', onclick: () => setHeadings(step, 180) },
                { label: 'Keep the heading from before', onclick: () => setHeadings(step, null) },
              ], { right: true });
            },
          }),
          pursuit && button({ icon: 'plus', title: 'Add a waypoint at the end', onclick: () => addPointAfterLast(step) }),
        ],
      }, poseTable(pointRows(step))),
      pursuit ? speedSection(step) : pidSection(step),
      section('End', null, h('p', { class: 'note' }, 'Ends when the robot is inside the tolerance and has stopped.'), timeoutRow(step, true)),
      whileDriving(step),
      resultSection(step),
    ];
  }

  // ----- actions, waits, start -----

  const lockToggle = (step) => toggle({
    label: 'Lock the wheels in an X', hint: 'Harder to push while the robot stands still', value: step.lock,
    onChange: (on) => edit(step, null, (s) => { s.lock = on; }),
  });

  function actionPanel(step) {
    return [
      stepHeader(step, 'bolt'),
      section('Your subsystem', null,
        h('p', { class: 'note' }, 'The export writes an empty method with this name for your own command: a shooter, an intake, an arm.'),
        row('Takes about', numberField({ value: step.seconds, min: 0, max: 60, step: 0.1, unit: 's', label: 'Duration', onChange: (v) => edit(step, 'seconds', (s) => { s.seconds = v; }) })),
        timeoutRow(step), lockToggle(step)),
      resultSection(step),
    ];
  }

  function waitPanel(step) {
    const time = step.mode === 'time';
    return [
      stepHeader(step, 'clock'),
      section('Wait', null,
        segmented({
          value: step.mode, label: 'Wait for', class: 'wide',
          options: [{ value: 'time', label: 'For a time' }, { value: 'condition', label: 'Until something' }],
          onChange: (v) => edit(step, null, (s) => { s.mode = v; }),
        }),
        !time && h('p', { class: 'note' }, 'The export writes an empty method that returns true when the robot may go on, for example when a sensor sees a game piece.'),
        !time && row('Condition', textField({ value: step.condition, placeholder: 'intake full', label: 'Condition', onChange: (v) => edit(step, 'condition', (s) => { s.condition = v; }) })),
        row(time ? 'Time' : 'Takes about', numberField({ value: step.seconds, min: 0, max: 60, step: 0.1, unit: 's', label: 'Duration', onChange: (v) => edit(step, 'seconds', (s) => { s.seconds = v; }) })),
        !time && timeoutRow(step), lockToggle(step)),
      resultSection(step),
    ];
  }

  function startPanel() {
    const { project } = state;
    const field = SV.fields.get(project.field);
    const set = (key, v) => store.change(`start/${key}`, (p) => { p.start[key] = v; });
    const report = SV.checks.startReport(project, field);
    return [
      h('header', { class: 'inspector-head' }, h('span', { class: 'swatch' }, icon('flag')), h('h2', null, 'Start')),
      section('Pose', null, poseTable([{ key: 'start', name: 'At', pose: project.start, set, selected: false }]),
        h('p', { class: 'note' }, 'Center of the robot, in inches from the field center.')),
      field.starts.length > 0 && section('Presets', null, h('div', { class: 'choices' }, field.starts.map((preset) => {
        const pose = SV.fields.startPose(field, preset, project.alliance, project.robot);
        const { start } = project;
        const active = Math.hypot(pose.x - start.x, pose.y - start.y) < 0.01 && Math.abs(normDeg(pose.heading - start.heading)) < 0.01;
        return h('button', {
          type: 'button', key: preset.name, class: cx('choice', active && 'active'), onclick: () => store.change(null, (p) => { p.start = { ...pose }; }),
        }, h('span', null, preset.name), h('small', null, `${num(pose.x, 2)}, ${num(pose.y, 2)}, ${num(pose.heading)}°`));
      }))),
      section(field.rules ? 'Starting rules' : 'Check', null, h('ul', { class: 'rules' }, report.map((r) => h('li', { key: r.label, class: r.ok ? 'ok' : 'bad' },
        icon(r.ok ? 'check' : 'close'), h('span', null, r.ok ? r.label : r.problem))))),
    ];
  }

  // ----- the project -----

  async function chooseFieldPicture() {
    const file = await SV.menu.pickFile('image/png,image/jpeg,image/webp');
    if (!file) return;
    try {
      const image = await shrink(file);
      store.change(null, (p) => {
        p.field = 'custom';
        p.customField = { name: file.name.slice(0, 80), image, turns: 0 };
      });
    } catch (error) {
      SV.menu.toast('This picture could not be read.');
    }
  }

  /** Re-encodes the picture at a size that fits into the browser's storage. */
  async function shrink(file) {
    const picture = await createImageBitmap(file);
    const size = Math.min(1400, Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    context.drawImage(picture, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  function fieldSection() {
    const { project } = state;
    const field = SV.fields.get(project.field);
    const options = SV.fields.list.map((f) => ({ value: f.id, label: f.season === 'any season' ? f.name : `${f.name}  (${f.season})` }));
    return section('Field', null,
      selectField({ value: project.field, options, label: 'Field map', class: 'wide', onChange: (v) => store.change(null, (p) => { p.field = v; }) }),
      field.custom && h('div', { class: 'button-row' },
        button({ icon: 'image', label: project.customField ? 'Change picture' : 'Choose picture', onclick: chooseFieldPicture }),
        project.customField && button({ icon: 'rotate', title: 'Turn the picture', onclick: () => store.change(null, (p) => { p.customField = { ...p.customField, turns: (p.customField.turns + 3) % 4 }; }) })),
      field.custom && h('p', { class: 'note' }, 'A square picture of the 12 × 12 ft field from above, with the audience at the bottom.'));
  }

  function checkList() {
    const { checks } = state;
    if (!checks.length) return h('p', { class: 'all-good' }, icon('check'), 'No problems found');
    return h('ul', { class: 'checks' }, checks.map((c, i) => h('li', { key: `${i}${c.text}` }, h('button', {
      type: 'button', onclick: () => {
        if (c.stepId) store.select(c.stepId === 'start' ? { type: 'start' } : { type: 'step', stepId: c.stepId, pointId: c.pointId });
        if (c.time !== null) {
          SV.playback.stop();
          SV.playback.seek(c.time);
        }
      },
    }, levelIcon(c.level), h('span', null, c.text)))));
  }

  function projectPanel() {
    const { project } = state;
    const { robot, code } = project;
    return [
      h('header', { class: 'inspector-head' }, h('span', { class: 'swatch' }, icon('file')),
        textField({ value: project.name, label: 'Name of the auto', class: 'title', onChange: (v) => store.change('name', (p) => { p.name = v; }) })),
      fieldSection(),
      section('Robot', { tools: button({ label: 'Edit', kind: 'small', onclick: () => SV.dialogs.robot() }) },
        h('dl', { class: 'stats' },
          stat('Name', robot.name), stat('Size', `${num(robot.length)} × ${num(robot.width)} in`),
          stat('Top speed', `${num(robot.maxSpeed, 2)} m/s`, `${Math.round(robot.maxSpeed / IN)} in/s`))),
      section('Code', { tools: button({ label: 'Export', kind: 'small', onclick: () => SV.dialogs.exportCode() }) },
        segmented({
          value: code.library, label: 'NextFTC version', class: 'wide',
          options: [{ value: 'v1', label: 'NextFTC v1' }, { value: 'v2', label: 'NextFTC v2' }],
          onChange: (v) => store.change(null, (p) => { p.code.library = v; }),
        })),
      section('Checks', null, checkList()),
      h('p', { class: 'note tip' }, 'Select a step or a point on the field to edit it here.'),
    ];
  }

  // ----- drawing -----

  function draw() {
    const { selection } = state;
    const step = store.selectedStep();
    const panel = selection.type === 'start' ? startPanel()
      : !step ? projectPanel()
        : step.type === 'drive' ? drivePanel(step)
          : step.type === 'action' ? actionPanel(step) : waitPanel(step);
    // a new key per selection: fields of another step must not be reused while one is being edited
    render(frame, h('div', { key: step ? step.id : selection.type, class: 'inspector-body' }, panel));
  }

  function mount(element) {
    frame = element;
    store.subscribe(draw);
  }

  SV.inspector = { mount, removeStep, removePoint, duplicateStep, splitPath, limitFields, gainFields, checkList, LIMITS };
})(typeof window !== 'undefined' ? window : globalThis);
