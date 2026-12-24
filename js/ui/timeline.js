/* The left panel: every step of the auto in order. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { h, render, cx } = SV.vdom;
  const { icon, button, levelIcon } = SV.widgets;
  const { fixed, num, clamp } = SV.util;
  const { store } = SV;
  const { state } = store;

  let frame;

  const STEP_ICONS = { pursuit: 'path', pid: 'target', action: 'bolt', wait: 'clock' };
  const iconOf = (step) => STEP_ICONS[step.type === 'drive' ? step.controller : step.type];

  /** One line under the name, short enough for the panel. */
  function describe(step) {
    const parts = [];
    if (step.type === 'drive') {
      if (step.controller === 'pursuit') parts.push('Pure Pursuit', SV.project.presetName(step.limits.preset));
      else parts.push(...(step.gains ? ['PID', 'own gains'] : ['PID to Position']));
    } else if (step.type === 'action') {
      parts.push(step.seconds > 0 ? 'Action' : 'Instant action');
    } else {
      parts.push(step.mode === 'condition' ? 'Wait until' : 'Wait');
    }
    if (step.lock) parts.push('X-lock');
    return parts.join(' · ');
  }

  function sideAction(step, action) {
    const { selection } = state;
    const where = action.trigger === 'near' && action.pointId
      ? `at waypoint ${step.points.findIndex((p) => p.id === action.pointId) + 1}`
      : action.delay > 0 ? `after ${num(action.delay)} s` : 'right away';
    return h('button', {
      type: 'button', key: action.id, class: cx('side', selection.actionId === action.id && 'selected'),
      onclick: () => store.select({ type: 'step', stepId: step.id, actionId: action.id }),
    }, icon('bolt'), h('span', null, action.name), h('small', null, where));
  }

  function row(step, index) {
    const { selection, sim, checks } = state;
    const record = sim.steps[index];
    const problem = checks.find((c) => c.stepId === step.id);
    const took = record.start === null ? null : (record.end === null ? sim.duration : record.end) - record.start;
    return h('li', {
      key: step.id, class: cx('step', step.type, selection.type === 'step' && selection.stepId === step.id && 'selected'),
      'data-step': step.id, style: { '--color': step.color || 'var(--ink-3)' },
    },
    h('button', {
      type: 'button', class: 'step-main', 'aria-current': selection.stepId === step.id ? 'true' : undefined,
      onclick: () => {
        store.select({ type: 'step', stepId: step.id });
        if (!SV.playback.isPlaying() && record.start !== null) SV.playback.seek(record.start);
      },
    },
    h('span', { class: 'step-icon' }, icon(iconOf(step))),
    h('span', { class: 'step-text' }, h('span', { class: 'step-name' }, step.name), h('span', { class: 'step-info' }, describe(step))),
    problem && h('span', { title: problem.text }, levelIcon(problem.level)),
    h('span', { class: cx('step-time', record.timedOut && 'cut'), title: record.timedOut ? 'Ended by its timeout' : 'Simulated time' },
      took === null ? '–' : h('span', null, fixed(took, 1), h('small', null, 's')),
      step.timeout !== null && h('small', { class: 'step-max' }, `max ${num(step.timeout)} s`))),
    h('span', { class: 'step-grip', title: 'Drag to reorder (or Alt + arrow keys)', onpointerdown: (e) => startReorder(e, step.id) }, icon('grip')),
    step.type === 'drive' && step.actions.length > 0 && h('div', { class: 'sides' }, step.actions.map((a) => sideAction(step, a))));
  }

  function startRow() {
    const { start } = state.project;
    const problem = state.checks.find((c) => c.stepId === 'start');
    return h('li', { key: 'start', class: cx('step', 'start', state.selection.type === 'start' && 'selected') },
      h('button', {
        type: 'button', class: 'step-main', onclick: () => {
          store.select({ type: 'start' });
          if (!SV.playback.isPlaying()) SV.playback.seek(0);
        },
      },
      h('span', { class: 'step-icon' }, icon('flag')),
      h('span', { class: 'step-text' }, h('span', { class: 'step-name' }, 'Start'),
        h('span', { class: 'step-info' }, `${num(start.x, 2)}, ${num(start.y, 2)}, ${num(start.heading, 1)}°`)),
      problem && h('span', { title: problem.text }, levelIcon(problem.level))));
  }

  /** Scrolls the list, but not the page, until the selected step can be seen. */
  function reveal() {
    const list = frame.querySelector('.steps');
    const selected = list.querySelector('.step.selected');
    if (!selected) return;
    const [box, own] = [list, selected].map((el) => el.getBoundingClientRect());
    if (own.top < box.top) list.scrollTop -= box.top - own.top + 6;
    else if (own.bottom > box.bottom) list.scrollTop += own.bottom - box.bottom + 6;
  }

  function draw(_, what) {
    const { project, sim } = state;
    const allowed = SV.fields.get(project.field).autoSeconds;
    const over = sim.duration > allowed;
    render(frame,
      h('header', { class: 'panel-head' },
        h('h2', null, 'Steps'),
        h('span', { class: cx('total', over && 'over') }, h('b', null, `${sim.finished ? '' : '> '}${fixed(sim.duration, 1)}`), ` / ${allowed} s`),
        h('div', { class: cx('meter', over && 'over') }, h('span', { style: { width: `${clamp(sim.duration / allowed * 100, 0, 100).toFixed(1)}%` } }))),
      h('ol', { class: 'steps' }, startRow(), project.steps.map(row),
        !project.steps.length && h('li', { key: 'empty', class: 'empty' }, 'No steps yet. Draw a path on the field, or add one below.')),
      h('div', { class: 'add-row' },
        button({ icon: 'path', label: 'Path', title: 'Draw a Pure Pursuit path (P)', class: cx(state.tool === 'path' && 'active'), onclick: () => SV.fieldView.chooseTool('path') }),
        button({ icon: 'target', label: 'Move', title: 'Add a PID to Position move (T)', class: cx(state.tool === 'pid' && 'active'), onclick: () => SV.fieldView.chooseTool('pid') }),
        button({ icon: 'bolt', label: 'Action', title: 'Add a subsystem action that runs while the robot stands still (A)', onclick: addAction }),
        button({ icon: 'clock', label: 'Wait', title: 'Add a wait (W)', onclick: addWait })));
    markCurrent(SV.playback.time());
    if (what.selection) reveal();
  }

  /** Adds a step and puts the cursor into its name. */
  function add(step) {
    SV.fieldView.insertStep(step);
    store.flush();
    const field = document.querySelector('#inspector input.text');
    if (field) field.select();
  }

  const addAction = () => add(SV.project.makeAction(SV.project.nextName(state.project, 'Action'), 1));
  const addWait = () => add(SV.project.makeWait(1));

  /** The bar that runs through the step being played. */
  function markCurrent(seconds) {
    if (!frame || !state.sim) return;
    const rows = frame.querySelectorAll('.step[data-step]');
    const started = state.sim.steps.filter((s) => s.start !== null && s.start <= seconds + 1e-6);   // they start in order
    const now = seconds > 0 ? started.length - 1 : -1;
    rows.forEach((el, i) => {
      const record = state.sim.steps[i];
      if (i !== now || !record || record.start === null) {
        el.removeAttribute('data-now');
        return;
      }
      const end = record.end === null ? state.sim.duration : record.end;
      el.setAttribute('data-now', '');
      el.querySelector('.step-main').style.setProperty('--done', `${clamp((seconds - record.start) / Math.max(0.02, end - record.start), 0, 1) * 100}%`);
    });
  }

  // ----- reordering -----

  function move(id, to) {
    const from = store.stepIndex(id);
    if (from < 0 || to < 0 || to >= state.project.steps.length || to === from) return;
    store.change(null, (p) => { p.steps.splice(to, 0, p.steps.splice(from, 1)[0]); });
  }

  function startReorder(event, id) {
    if (event.button !== 0) return;
    event.preventDefault();
    const grip = event.currentTarget;
    const list = frame.querySelector('.steps');
    const rows = [...list.querySelectorAll('.step[data-step]')];
    const from = rows.findIndex((r) => r.dataset.step === id);
    const boxes = rows.map((r) => r.getBoundingClientRect());
    const startY = event.clientY;
    let to = from;
    grip.setPointerCapture(event.pointerId);
    rows[from].classList.add('dragged');

    const onMove = (e) => {
      const middle = boxes[from].top + boxes[from].height / 2 + e.clientY - startY;
      to = boxes.filter((b, i) => i !== from && b.top + b.height / 2 < middle).length;
      rows.forEach((r, i) => {
        let shift = 0;
        if (i === from) shift = e.clientY - startY;
        else if (i > from && i <= to) shift = -boxes[from].height - 4;
        else if (i < from && i >= to) shift = boxes[from].height + 4;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const onEnd = (e) => {
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerup', onEnd);
      grip.removeEventListener('pointercancel', onEnd);
      rows[from].classList.remove('dragged');
      for (const r of rows) r.style.transform = '';
      if (e.type === 'pointerup') move(id, to);
    };
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', onEnd);
    grip.addEventListener('pointercancel', onEnd);
  }

  function mount(element) {
    frame = element;
    store.subscribe(draw);
    SV.playback.onTick(markCurrent);
  }

  SV.timeline = { mount, move, addAction, addWait, iconOf };
})(typeof window !== 'undefined' ? window : globalThis);
