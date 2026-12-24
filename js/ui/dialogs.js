/* Dialogs: the robot, the autos in this browser, help. The export dialog has its own file. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { h, render, cx } = SV.vdom;
  const { icon, button, numberField, textField, section, row } = SV.widgets;
  const { IN, clone, num } = SV.util;
  const { store } = SV;
  const { state } = store;

  // ----- one dialog at a time -----

  let current = null;

  /** show({title, class, draw}): draw() returns the content and runs again after every change. */
  function show(options) {
    if (current) current.el.close();
    const el = document.createElement('dialog');
    el.className = cx('dialog', options.class);
    document.body.append(el);
    const dialog = { el, options, off: store.subscribe(redraw) };
    current = dialog;
    el.addEventListener('close', () => {
      dialog.off();
      el.remove();
      if (current === dialog) current = null;
    });
    el.addEventListener('pointerdown', (event) => { if (event.target === el) el.close(); });   // outside the box
    redraw();
    el.showModal();
  }

  function redraw() {
    if (!current) return;
    const { el, options } = current;
    render(el, h('div', { class: 'dialog-box' },
      h('header', { class: 'dialog-head' }, h('h2', null, options.title), button({ icon: 'close', title: 'Close', onclick: () => el.close() })),
      options.draw()));
  }

  const close = () => { if (current) current.el.close(); };
  const isOpen = () => current !== null;

  // ----- robot -----

  const robotEdit = (key, fn) => store.change(`robot/${key}`, (p) => fn(p.robot));

  /** A row with the name of the constant in DrivetrainConstants.java. */
  const constantRow = (label, constant, ...fields) => h('div', { class: 'row', key: constant || label },
    h('span', { class: 'row-label' }, label, constant && h('code', null, constant)), h('div', { class: 'row-fields' }, fields));

  function sizeFields(robot) {
    const inches = (key, min, max, label) => numberField({
      value: robot[key], min, max, step: 0.25, unit: 'in', label, onChange: (v) => robotEdit(key, (r) => { r[key] = v; }),
    });
    return section('Size', null,
      row('Name', textField({ value: robot.name, label: 'Robot name', onChange: (v) => robotEdit('name', (r) => { r.name = v; }) })),
      row('Length, front to back', inches('length', 4, 36, 'Length')),
      row('Width, side to side', inches('width', 4, 36, 'Width')),
      constantRow('Wheel base', 'WHEEL_BASE_METERS', inches('wheelBase', 2, 36, 'Wheel base')),
      constantRow('Track width', 'TRACK_WIDTH_METERS', inches('trackWidth', 2, 36, 'Track width')),
      constantRow('Top speed', 'MAX_SPEED_MPS', h('small', { class: 'converted' }, `${Math.round(robot.maxSpeed / IN)} in/s`),
        numberField({ value: robot.maxSpeed, min: 0.1, max: 10, step: 0.05, unit: 'm/s', label: 'Top speed', onChange: (v) => robotEdit('maxSpeed', (r) => { r.maxSpeed = v; }) })));
  }

  function presetTable(robot) {
    const { LIMITS } = SV.inspector;
    const cells = (limits, name, set) => LIMITS.map((l) => numberField({
      value: limits[l.key], min: 0.01, max: 50, step: l.step, label: `${name} ${l.label}`, onChange: (v) => set(l.key, v),
    }));
    const rename = (preset, id) => store.change(`robot/preset/${robot.presets.indexOf(preset)}`, (p) => {
      if (p.robot.presets.some((x) => x.id === id && x.id !== preset.id)) return;
      for (const s of p.steps) if (s.type === 'drive' && s.limits.preset === preset.id) s.limits.preset = id;
      p.robot.presets.find((x) => x.id === preset.id).id = id;
    });
    const remove = (preset) => store.change(null, (p) => {
      const { id, ...limits } = p.robot.presets.find((x) => x.id === preset.id);
      for (const s of p.steps) if (s.type === 'drive' && s.limits.preset === id) s.limits = { preset: 'CUSTOM', ...limits };
      p.robot.presets = p.robot.presets.filter((x) => x.id !== id);
    });
    const add = () => store.change(null, (p) => {
      let n = 1;
      while (p.robot.presets.some((x) => x.id === `PATH_NEW_${n}`)) n += 1;
      p.robot.presets.push({ id: `PATH_NEW_${n}`, ...clone(p.robot.defaults) });
    });
    return section('Path speed presets', { tools: button({ icon: 'plus', title: 'Add a preset', onclick: add }) },
      h('div', { class: 'preset-table' },
        h('div', { class: 'preset-row head' }, h('span', null, 'Constant'), h('span', null, 'Speed m/s'), h('span', null, 'Lookahead m'),
          h('span', null, 'Accel m/s²'), h('span', null, 'Corner m/s²'), h('span')),
        robot.presets.map((preset, i) => h('div', { class: 'preset-row', key: i },
          textField({ value: preset.id, label: 'Constant name', pattern: /^[A-Za-z_]\w*$/, class: 'code', maxlength: 40, onChange: (v) => rename(preset, v) }),
          cells(preset, preset.id, (key, v) => robotEdit(`${i}/${key}`, (r) => { r.presets[i][key] = v; })),
          button({ icon: 'close', title: `Remove ${preset.id}`, onclick: () => remove(preset) }))),
        h('div', { class: 'preset-row', key: 'defaults' }, h('span', { class: 'default-name' }, 'Without a preset'),
          cells(robot.defaults, 'Default', (key, v) => robotEdit(`defaults/${key}`, (r) => { r.defaults[key] = v; })), h('span'))));
  }

  function controllerFields(robot) {
    const field = (key, options) => numberField({ value: robot[key], min: 0.001, max: 20, step: 0.01, onChange: (v) => robotEdit(key, (r) => { r[key] = v; }), ...options });
    return section('Controllers', null,
      h('p', { class: 'note' }, h('code', null, 'autoPIDConstants'), ' in PIDToPosition and at the end of FollowPath'),
      SV.inspector.gainFields(robot.gains, (part, key, v) => robotEdit(`gains/${part}/${key}`, (r) => { r.gains[part][key] = v; })),
      constantRow('Final PID takes over at', 'PATH_HANDOFF', field('handoff', { unit: 'm', label: 'Handoff distance' })),
      constantRow('Counts as stopped below', 'SETTLE_SPEED', field('settleSpeed', { unit: 'm/s', label: 'Settle speed' })),
      constantRow('and turning slower than', 'SETTLE_TURN_RATE', field('settleTurnRate', { unit: 'rad/s', label: 'Settle turn rate' })),
      constantRow('Steering PID', 'LF_STEER_P/I/D', ['kP', 'kI', 'kD'].map((k) => numberField({
        value: robot.steer[k], min: 0, max: 100, step: k === 'kP' ? 0.05 : 0.005, label: `Steering ${k}`, title: k, onChange: (v) => robotEdit(`steer/${k}`, (r) => { r.steer[k] = v; }),
      }))));
  }

  const SIM = [
    { key: 'loopMs', label: 'Loop time', unit: 'ms', min: 2, max: 100, step: 1, hint: 'Your robot’s average loop' },
    { key: 'driveResponse', label: 'Drive response', unit: 's', min: 0.01, max: 2, step: 0.01, hint: 'Time for the wheels to reach 63 % of a new speed' },
    { key: 'grip', label: 'Tire grip', unit: 'm/s²', min: 0.5, max: 50, step: 0.5, hint: 'Hardest braking or cornering before the wheels slip' },
    { key: 'steerSpeed', label: 'Module turning speed', unit: '°/s', min: 30, max: 5000, step: 10, hint: 'Fastest a module turns' },
    { key: 'steerFullPower', label: 'Reached at servo power', unit: '', min: 0.05, max: 1, step: 0.05, hint: 'Servo power from which a module turns that fast' },
  ];

  function simulationFields(robot) {
    return section('Simulation', null,
      h('p', { class: 'note' }, 'These describe the real robot, not your code. They start as estimates: change them until the simulated time of a known path matches the robot.'),
      SIM.map((s) => h('div', { class: 'row', key: s.key, title: s.hint }, h('span', { class: 'row-label' }, s.label, h('small', null, s.hint)),
        h('div', { class: 'row-fields' }, numberField({
          value: robot.sim[s.key], min: s.min, max: s.max, step: s.step, unit: s.unit, label: s.label,
          onChange: (v) => robotEdit(`sim/${s.key}`, (r) => { r.sim[s.key] = v; }),
        })))));
  }

  async function importConstants() {
    const file = await SV.menu.pickFile('.java,text/plain');
    if (!file) return;
    const { robot, found, missing } = SV.javaImport.readConstants(await file.text(), state.project.robot);
    if (!found.length) {
      SV.menu.toast('No drivetrain constants found in this file.');
      return;
    }
    store.change(null, (p) => {
      const known = new Set(robot.presets.map((x) => x.id));
      for (const s of p.steps) {
        if (s.type === 'drive' && !known.has(s.limits.preset) && s.limits.preset !== 'DEFAULT' && s.limits.preset !== 'CUSTOM') {
          s.limits = { preset: 'CUSTOM', ...SV.project.limitsOf(s, p.robot) };
        }
      }
      p.robot = robot;
    });
    imported = { name: file.name, found, missing };
    redraw();
  }

  let imported = null;

  function robotDialog() {
    imported = null;
    show({
      title: 'Robot', class: 'robot-dialog', draw: () => {
        const { robot } = state.project;
        return [
          h('div', { class: 'dialog-tools' },
            button({ icon: 'upload', label: 'Import DrivetrainConstants.java', onclick: importConstants }),
            button({ icon: 'check', label: 'Use for new autos', title: 'New autos in this browser start with this robot', onclick: () => { store.rememberRobot(); SV.menu.toast('New autos start with this robot.'); } }),
            button({ label: 'Reset', title: 'Back to the default robot', onclick: () => { store.change(null, (p) => { resetRobot(p); }); } })),
          imported && h('div', { class: 'import-result' }, icon('check'), h('p', null,
            h('b', null, `${imported.found.length} values read from ${imported.name}. `),
            imported.missing.length > 0 && [`Not found, so unchanged: `, h('code', null, imported.missing.join(', ')), '. '],
            'Length, width and the simulation values are not in that file.')),
          h('div', { class: 'columns' }, h('div', null, sizeFields(robot), controllerFields(robot)), h('div', null, presetTable(robot), simulationFields(robot))),
        ];
      },
    });
  }

  function resetRobot(project) {
    project.robot = SV.project.defaultRobot();
    for (const s of project.steps) {
      if (s.type === 'drive' && !['DEFAULT', 'CUSTOM'].includes(s.limits.preset) && !project.robot.presets.some((x) => x.id === s.limits.preset)) s.limits = { preset: 'DEFAULT' };
    }
  }

  // ----- autos in this browser -----

  let confirming = null;

  function openDialog() {
    confirming = null;
    show({
      title: 'Open an auto', class: 'open-dialog', draw: () => {
        const autos = store.library();
        return [
          h('p', { class: 'note' }, 'Autos are saved in this browser only. Use File > Save file to back them up or share them.'),
          h('ul', { class: 'library' }, autos.map((a) => h('li', { key: a.id, class: cx(a.id === state.id && 'current') },
            h('button', {
              type: 'button', class: 'library-main', onclick: () => {
                if (a.id !== state.id && !store.openSaved(a.id)) SV.menu.toast('This auto is damaged and could not be opened.');
                else close();
              },
            }, h('span', { class: cx('dot', a.alliance) }), h('span', { class: 'library-name' }, a.name || 'Untitled'),
            h('small', null, a.id === state.id ? 'open now' : new Date(a.saved).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))),
            a.id !== state.id && button({
              icon: confirming === a.id ? null : 'trash', label: confirming === a.id ? 'Delete?' : null, kind: confirming === a.id ? 'danger' : null,
              title: `Delete ${a.name}`, onclick: () => {
                if (confirming === a.id) store.removeSaved(a.id);
                confirming = confirming === a.id ? null : a.id;
                redraw();
              },
            }))),
          !autos.length && h('li', { class: 'empty' }, 'Nothing saved yet.')),
          h('div', { class: 'dialog-tools end' }, button({ icon: 'folder', label: 'Open a file', onclick: () => { close(); SV.app.openFile(); } })),
        ];
      },
    });
  }

  // ----- help -----

  const KEYS = [
    ['Edit', [
      ['V', 'Select and move'], ['P', 'Draw a Pure Pursuit path'], ['T', 'Add a PID to Position move'], ['A', 'Add an action'], ['W', 'Add a wait'],
      ['Enter', 'Finish the path'], ['Double-click a path', 'Insert a waypoint'],
      ['Right-click', 'Drive or start here, split a path'], ['⌫', 'Delete the waypoint or step'], ['⌘D', 'Duplicate the step'],
      ['⌘Z, ⇧⌘Z', 'Undo, redo'],
    ]],
    ['Move precisely', [
      ['Arrow keys', 'Move by the snap distance'], ['⇧ + arrows', 'Move by 6 in'], ['⌥ + arrows', 'Move by 0.1 in'], ['[ and ]', 'Turn by 15°'],
      ['Hold ⌥ while dragging', 'No snapping'], ['Hold ⇧ while dragging', 'Along one axis'], ['Type 72 - 6.25', 'Fields can calculate'],
    ]],
    ['View and play', [
      ['Space', 'Play or pause'], ['Home', 'Back to the start'], ['Scroll, + and −', 'Zoom'], ['0', 'Whole field'], ['R', 'Measure'], ['⌘E', 'Export Java'],
      ['⌘S', 'Save file'], ['⌘O', 'Open'],
    ]],
  ];
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const keyName = (keys) => (isMac ? keys : keys.replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+').replace(/⌥/g, 'Alt').replace(/⇧/g, 'Shift').replace(/⌫/g, 'Delete'));

  function helpDialog() {
    show({
      title: 'Help', class: 'help-dialog', draw: () => [
        h('div', { class: 'help-intro' },
          h('p', null, 'Plan a swerve auto on the field, watch what your own controllers do with it, then export the Java file for NextFTC.'),
          h('ol', null,
            h('li', null, h('b', null, 'Robot: '), 'enter your robot, or import your ', h('code', null, 'DrivetrainConstants.java'), '.'),
            h('li', null, h('b', null, 'Draw: '), 'click ', h('b', null, 'Path'), ' for smooth drives through several waypoints (FollowPath) or ', h('b', null, 'Move'), ' for a straight, exact one (PIDToPosition).'),
            h('li', null, h('b', null, 'Actions: '), 'add a step for every shooter, intake or arm move. The export leaves those empty and marks them with ', h('code', null, 'TODO'), '.'),
            h('li', null, h('b', null, 'Export: '), 'pick NextFTC v1 or v2 and put the file into your ', h('code', null, 'autonomous'), ' package.')),
          h('p', { class: 'note' }, 'Solid lines are where the simulated robot really drives; thin lines are the plan. The simulation runs the same math as the robot code, but the robot itself is only modeled, so always test on the field.')),
        h('div', { class: 'keys' }, KEYS.map(([title, keys]) => h('section', null, h('h3', null, title), h('dl', null, keys.map(([k, what]) => [h('dt', null, h('kbd', null, keyName(k))), h('dd', null, what)]))))),
      ],
    });
  }

  SV.dialogs = { show, redraw, close, isOpen, robot: robotDialog, open: openDialog, help: helpDialog, num };
})(typeof window !== 'undefined' ? window : globalThis);
