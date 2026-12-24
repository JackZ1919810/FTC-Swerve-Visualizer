/* Puts the page together: top bar, files, keyboard shortcuts, theme. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { h, render, cx } = SV.vdom;
  const { icon, button, segmented, textField, levelIcon } = SV.widgets;
  const { fixed } = SV.util;
  const { store } = SV;
  const { state } = store;

  // ----- theme -----

  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => (state.settings.theme === 'auto' ? systemDark.matches : state.settings.theme === 'dark');
  const applyTheme = () => { document.documentElement.dataset.theme = isDark() ? 'dark' : 'light'; };

  function switchTheme() {
    const next = isDark() ? 'light' : 'dark';
    store.set({ theme: (next === 'dark') === systemDark.matches ? 'auto' : next });
  }

  // ----- files -----

  const fileName = (name) => name.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-') || 'auto';

  function saveFile() {
    SV.menu.download(`${fileName(state.project.name)}.swerve.json`, JSON.stringify(state.project, null, 2), 'application/json');
  }

  async function openFile(file) {
    const picked = file || await SV.menu.pickFile('.json,application/json');
    if (!picked) return;
    try {
      store.open(SV.project.read(JSON.parse(await picked.text())));
      SV.menu.toast(`Opened ${picked.name}`);
    } catch (error) {
      SV.menu.toast(error instanceof SyntaxError ? 'This is not a project file.' : error.message);
    }
  }

  function duplicate(mirror) {
    const copy = mirror ? SV.project.mirrored(state.project) : store.clone(state.project);
    if (!mirror || copy.name === state.project.name) copy.name = mirror ? `${copy.name} (${copy.alliance})` : `${copy.name} copy`;
    store.open(copy);
    SV.menu.toast(mirror ? `This is the ${copy.alliance} version. The original is under File > Open.` : 'This is the copy. The original is under File > Open.');
  }

  /** The simulated run as a table, to compare it with a log of the robot. */
  function saveTrace() {
    const { trace } = state.sim;
    const lines = ['time_s,x_in,y_in,heading_deg,speed_mps,turn_rate_radps,step'];
    for (let i = 0; i < trace.length; i++) {
      const step = state.project.steps[trace.step[i]];
      const name = step ? `"${step.name.replace(/"/g, '""')}"` : '';
      lines.push([fixed(i * trace.dt, 3), fixed(trace.x[i], 3), fixed(trace.y[i], 3), fixed(SV.util.normDeg(trace.heading[i] / SV.util.RAD), 2),
        fixed(trace.speed[i], 3), fixed(trace.omega[i], 3), name].join(','));
    }
    SV.menu.download(`${fileName(state.project.name)}.csv`, `${lines.join('\n')}\n`, 'text/csv');
  }

  const key = (letter, shift) => (/Mac|iPhone|iPad/.test(navigator.platform) ? `${shift ? '⇧' : ''}⌘${letter}` : `Ctrl+${shift ? 'Shift+' : ''}${letter}`);

  const fileMenu = () => [
    { icon: 'plus', label: 'New auto', onclick: () => store.open(store.newProject()) },
    { icon: 'folder', label: 'Open…', hint: key('O'), onclick: () => SV.dialogs.open() },
    { icon: 'upload', label: 'Open a file…', onclick: () => openFile() },
    null,
    { icon: 'download', label: 'Save file', hint: key('S'), onclick: saveFile },
    { icon: 'copy', label: 'Duplicate', onclick: () => duplicate(false) },
    { icon: 'mirror', label: `Duplicate for ${SV.project.other(state.project.alliance)}`, onclick: () => duplicate(true) },
    null,
    { icon: 'lines', label: 'Save simulated run as CSV', onclick: saveTrace },
    { icon: 'flag', label: 'Example auto', onclick: () => store.open(SV.example()) },
  ];

  // ----- top bar -----

  const LOGO = h('svg', { viewBox: '0 0 32 32', class: 'logo', 'aria-hidden': 'true' },
    h('rect', { x: 1.5, y: 1.5, width: 29, height: 29, rx: 8, class: 'logo-plate' }),
    h('circle', { cx: 16, cy: 16, r: 9.5, class: 'logo-ring' }),
    h('g', { transform: 'rotate(35 16 16)' },
      h('rect', { x: 13, y: 9.5, width: 6, height: 13, rx: 2, class: 'logo-wheel' }), h('path', { d: 'M16 6.5V1.8M13.6 4 16 1.6 18.4 4', class: 'logo-arrow' })));

  function drawTopBar() {
    const { project, checks } = state;
    const worst = checks.some((c) => c.level === 'error') ? 'error' : checks.length ? checks[0].level : null;
    const under = (e, right) => {
      const box = e.currentTarget.getBoundingClientRect();
      return [right ? box.right : box.left, box.bottom + 6];
    };
    render(document.getElementById('topbar'),
      h('div', { class: 'brand' }, LOGO, h('span', null, 'Swerve Visualizer')),
      button({ label: 'File', class: 'has-menu', onclick: (e) => SV.menu.open(...under(e), fileMenu()) }),
      button({ icon: 'undo', title: `Undo (${key('Z')})`, disabled: !state.canUndo, onclick: store.undo }),
      button({ icon: 'redo', title: `Redo (${key('Z', true)})`, disabled: !state.canRedo, onclick: store.redo }),
      h('div', { class: 'project-name' },
        textField({ value: project.name, label: 'Name of the auto', onChange: (v) => store.change('name', (p) => { p.name = v; }) }),
        !state.saved && h('span', { class: 'unsaved', title: 'This browser refused to store the auto. Use File > Save file.' }, icon('alert'), 'Not saved')),
      segmented({
        value: project.alliance, label: 'Alliance', class: 'alliance',
        options: [
          { value: 'red', label: 'Red', class: 'red', title: 'Turns the whole auto to the red side' },
          { value: 'blue', label: 'Blue', class: 'blue', title: 'Turns the whole auto to the blue side' },
        ],
        onChange: () => store.change(null, (p) => Object.assign(p, SV.project.mirrored(p))),
      }),
      button({ icon: 'robot', label: 'Robot', onclick: () => SV.dialogs.robot() }),
      h('button', {
        type: 'button', class: cx('button', 'checks-pill', worst), title: 'Problems found in this auto', onclick: () => {
          store.select(null);
          const list = document.querySelector('#inspector .checks, #inspector .all-good');
          if (list) list.scrollIntoView({ block: 'nearest' });
        },
      }, worst ? levelIcon(worst) : icon('check'), h('span', null, checks.length ? `${checks.length} ${checks.length === 1 ? 'problem' : 'problems'}` : 'No problems')),
      button({ icon: isDark() ? 'sun' : 'moon', title: isDark() ? 'Light theme' : 'Dark theme', onclick: switchTheme }),
      button({ icon: 'help', title: 'Help and shortcuts (?)', onclick: () => SV.dialogs.help() }),
      button({ icon: 'code', label: 'Export Java', kind: 'primary', title: key('E'), onclick: () => SV.dialogs.exportCode() }));
    document.title = `${project.name || 'Auto'} · Swerve Visualizer`;
  }

  // ----- keyboard -----

  const isTyping = () => {
    const el = document.activeElement;
    return !!el && (el.matches('input:not([type=checkbox]), textarea, select') || el.isContentEditable);
  };

  function deleteSelected() {
    const { selection } = state;
    const step = store.selectedStep();
    if (!step) return;
    if (selection.actionId) store.change(null, (p) => { const s = p.steps.find((x) => x.id === step.id); s.actions = s.actions.filter((a) => a.id !== selection.actionId); });
    else if (selection.pointId && step.points.length > 1) SV.inspector.removePoint(step, selection.pointId);
    else SV.inspector.removeStep(step);
  }

  const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

  /** Shortcuts with Command (or Ctrl). They also work while typing. */
  function commandKey(event) {
    const step = store.selectedStep();
    const run = {
      z: () => (event.shiftKey ? store.redo() : store.undo()),
      y: store.redo,
      s: saveFile,
      o: () => SV.dialogs.open(),
      e: () => SV.dialogs.exportCode(),
      d: () => step && SV.inspector.duplicateStep(step),
    }[event.key.toLowerCase()];
    if (!run) return;
    event.preventDefault();
    if (isTyping()) document.activeElement.blur();
    if (!SV.dialogs.isOpen() || 'zy'.includes(event.key.toLowerCase())) run();
  }

  function plainKey(event) {
    const step = store.selectedStep();
    if (ARROWS[event.key]) {
      if (event.altKey && step && ARROWS[event.key][1] && !state.selection.pointId) {
        SV.timeline.move(step.id, store.stepIndex(step.id) + ARROWS[event.key][1]);
        return true;
      }
      const amount = event.shiftKey ? 6 : event.altKey ? 0.1 : state.settings.snap || 0.5;
      return SV.fieldView.nudge(...ARROWS[event.key], amount);
    }
    if (event.altKey) return false;
    const run = {
      ' ': SV.playback.toggle,
      Home: () => SV.playback.seek(0),
      v: () => SV.fieldView.chooseTool('select'),
      p: () => SV.fieldView.chooseTool('path'),
      t: () => SV.fieldView.chooseTool('pid'),
      r: () => SV.fieldView.chooseTool('ruler'),
      a: SV.timeline.addAction,
      w: SV.timeline.addWait,
      Enter: SV.fieldView.finishDrawing,
      Escape: () => { if (!SV.fieldView.finishDrawing() && state.tool === 'select') store.select(null); },
      Backspace: deleteSelected,
      Delete: deleteSelected,
      '[': () => SV.fieldView.turn(15),
      ']': () => SV.fieldView.turn(-15),
      '+': () => SV.fieldView.zoomAt(1.4),
      '=': () => SV.fieldView.zoomAt(1.4),
      '-': () => SV.fieldView.zoomAt(1 / 1.4),
      0: SV.fieldView.fit,
      '?': () => SV.dialogs.help(),
    }[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!run) return false;
    run();
    return true;
  }

  function onKeyDown(event) {
    if (event.defaultPrevented || SV.menu.isOpen()) return;
    if (event.metaKey || event.ctrlKey) {
      commandKey(event);
      return;
    }
    if (SV.dialogs.isOpen() || isTyping()) return;
    // Enter and Space keep pressing a focused button
    if ((event.key === 'Enter' || event.key === ' ') && document.activeElement.matches('button, summary, a, input')) return;
    if (plainKey(event)) event.preventDefault();
  }

  /** A button keeps the focus after a mouse click, and Space would press it again instead of playing the auto. */
  function releaseClicked(event) {
    const el = document.activeElement;
    if (event.detail > 0 && el && el.matches('button') && !el.closest('dialog, .menu')) el.blur();
  }

  // ----- files dropped onto the page -----

  function acceptDrops() {
    addEventListener('dragover', (event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      document.body.classList.add('dropping');
    });
    addEventListener('dragleave', (event) => { if (!event.relatedTarget) document.body.classList.remove('dropping'); });
    addEventListener('drop', (event) => {
      document.body.classList.remove('dropping');
      const file = event.dataTransfer.files[0];
      if (!file) return;
      event.preventDefault();
      openFile(file);
    });
  }

  // ----- start -----

  function start() {
    applyTheme();
    systemDark.addEventListener('change', () => {
      applyTheme();
      store.set({});
    });
    store.subscribe((_, what) => { if (what.settings) applyTheme(); });
    store.subscribe(drawTopBar);
    SV.playback.mount(document.getElementById('playback'));
    SV.fieldView.mount(document.getElementById('field'));
    SV.timeline.mount(document.getElementById('timeline'));
    SV.inspector.mount(document.getElementById('inspector'));
    addEventListener('keydown', onKeyDown);
    addEventListener('click', releaseClicked);
    acceptDrops();

    const last = store.storage.get('last');
    if (!last || !store.openSaved(last)) store.open(store.library().length ? store.newProject() : SV.example());
  }

  SV.app = { start, openFile, saveFile };
  start();
})(typeof window !== 'undefined' ? window : globalThis);
