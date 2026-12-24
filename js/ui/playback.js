/* The bar at the bottom: play the simulated auto, scrub through it and see its speed over time. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { h, render, cx } = SV.vdom;
  const { button, selectField } = SV.widgets;
  const { clamp, fixed, num } = SV.util;
  const { store } = SV;
  const { state } = store;

  let frame;
  let seconds = 0;
  let playing = false;
  let lastFrame = 0;
  const tickers = new Set();

  const time = () => seconds;
  const duration = () => (state.sim ? state.sim.duration : 0);
  const onTick = (fn) => tickers.add(fn);

  function tick() {
    drawPlayhead();
    for (const fn of tickers) fn(seconds);
  }

  function seek(to) {
    seconds = clamp(to, 0, duration());
    tick();
  }

  function toggle() {
    playing = !playing;
    if (playing) {
      if (seconds >= duration() - 0.02) seconds = 0;
      lastFrame = performance.now();
      requestAnimationFrame(step);
    }
    drawBar();
  }

  function stop() {
    if (playing) toggle();
  }

  function step(now) {
    if (!playing) return;
    seconds += clamp((now - lastFrame) / 1000, 0, 0.1) * state.settings.rate;   // no jump after the tab was hidden
    lastFrame = now;
    if (seconds >= duration()) {
      if (state.settings.loop && duration() > 0) seconds = 0;
      else {
        seconds = duration();
        playing = false;
        drawBar();
      }
    }
    tick();
    if (playing) requestAnimationFrame(step);
  }

  // ----- controls and readout -----

  const RATES = [0.25, 0.5, 1, 2, 4];

  function drawBar() {
    const { settings } = state;
    render(frame.querySelector('.play-controls'),
      button({ icon: 'restart', title: 'Back to the start (Home)', onclick: () => seek(0) }),
      button({ icon: playing ? 'pause' : 'play', title: playing ? 'Pause (Space)' : 'Play (Space)', class: 'play', onclick: toggle }),
      button({ icon: 'loop', title: 'Repeat', class: cx(settings.loop && 'on'), 'aria-pressed': String(settings.loop), onclick: () => store.set({ loop: !settings.loop }) }),
      selectField({
        value: String(settings.rate), label: 'Playback speed', class: 'small',
        options: RATES.map((r) => ({ value: String(r), label: `${num(r)}×` })), onChange: (v) => store.set({ rate: Number(v) }),
      }));
  }

  function drawReadout() {
    const at = SV.simulator.sampleAt(state.sim.trace, seconds);
    const item = (name, value, unit, key) => h('span', { class: 'live' }, key && h('span', { class: key }),
      h('small', { class: 'name' }, name), value && h('b', null, value), unit && h('small', { class: 'unit' }, unit));
    render(frame.querySelector('.play-time'), h('b', null, fixed(seconds, 2)), h('span', null, `/ ${fixed(duration(), 2)} s`));
    // the last two are also the legend of the graph; what doesn't fit is left out from the end
    render(frame.querySelector('.play-readout'),
      item('X', fixed(at.x, 1), 'in'), item('Y', fixed(at.y, 1), 'in'), item('Heading', `${fixed(SV.util.normDeg(at.heading), 0)}°`),
      item('Speed', fixed(at.speed, 2), 'm/s', 'key-line'), item('Path limit', null, null, 'key-dash'));
  }

  // ----- speed graph and step strip -----

  const PLOT = { left: 34, right: 12, top: 8, height: 62, gap: 6, strip: 18, axis: 16 };
  let width = 600;
  let hover = null;            // seconds under the mouse
  let scrubbing = false;

  const scaleX = (t) => PLOT.left + t / Math.max(0.1, duration()) * (width - PLOT.left - PLOT.right);
  const timeAt = (x) => clamp((x - PLOT.left) / (width - PLOT.left - PLOT.right) * duration(), 0, duration());

  function topOfScale() {
    let most = 0.5;
    const { speed, limit } = state.sim.trace;
    for (let i = 0; i < speed.length; i++) most = Math.max(most, speed[i], isFinite(limit[i]) ? limit[i] : 0);
    return Math.ceil(most * 2) / 2;
  }

  function timeTicks() {
    const total = duration();
    const every = [0.5, 1, 2, 5, 10, 20].find((s) => total / s <= Math.max(4, width / 90)) || 30;
    const out = [];
    for (let t = 0; t <= total + 1e-6; t += every) out.push(t);
    return out;
  }

  function drawGraph() {
    const { sim, project, selection } = state;
    const { trace } = sim;
    const top = topOfScale();
    const y = (v) => PLOT.top + PLOT.height * (1 - v / top);
    const bottom = PLOT.top + PLOT.height;
    const stripTop = bottom + PLOT.gap;
    const allowed = SV.fields.get(project.field).autoSeconds;

    // about one sample per pixel
    const skip = Math.max(1, Math.floor(trace.length / Math.max(1, width - PLOT.left - PLOT.right)));
    let line = '';
    let limits = '';
    let lastLimit = NaN;
    for (let i = 0; i < trace.length; i += skip) {
      const x = scaleX(i * trace.dt).toFixed(1);
      line += `${line ? 'L' : 'M'}${x} ${y(trace.speed[i]).toFixed(1)}`;
      const limit = trace.limit[i];
      if (isFinite(limit)) {
        limits += limit === lastLimit ? `H${x}` : `M${x} ${y(limit).toFixed(1)}`;
      }
      lastLimit = limit;
    }
    const end = scaleX(duration()).toFixed(1);
    const ticks = [];
    for (let v = 0; v <= top; v += top <= 1.5 ? 0.5 : 1) ticks.push(v);

    render(frame.querySelector('.graph'),
      ticks.map((v) => h('g', null,
        h('path', { class: 'rule', d: `M${PLOT.left} ${y(v)}H${width - PLOT.right}` }),
        h('text', { class: 'tick-label', x: PLOT.left - 6, y: y(v), 'text-anchor': 'end' }, num(v, 2)))),
      timeTicks().map((t) => h('text', { class: 'tick-label', x: scaleX(t), y: stripTop + PLOT.strip + 9, 'text-anchor': t === 0 ? 'start' : 'middle' }, `${num(t)}${t === 0 ? ' s' : ''}`)),
      duration() > allowed && h('rect', { class: 'too-late', x: scaleX(allowed), y: PLOT.top, width: scaleX(duration()) - scaleX(allowed), height: PLOT.height + PLOT.gap + PLOT.strip }),
      line && h('path', { class: 'speed-area', d: `${line}L${end} ${bottom}L${PLOT.left} ${bottom}Z` }),
      limits && h('path', { class: 'speed-limit', d: limits }),
      line && h('path', { class: 'speed-line', d: line }),
      project.steps.map((step, i) => {
        const record = sim.steps[i];
        if (record.start === null) return null;
        const x0 = scaleX(record.start);
        const w = Math.max(1, scaleX(record.end === null ? duration() : record.end) - x0 - 2);
        const selected = selection.type === 'step' && selection.stepId === step.id;
        return h('g', { key: step.id, class: cx('strip', step.type, selected && 'selected'), style: { color: step.color || 'var(--ink-3)' } },
          h('title', null, step.name),
          h('rect', { x: x0, y: stripTop, width: w, height: PLOT.strip, rx: Math.min(4, w / 2) }),
          w > step.name.length * 5.6 + 6 && h('text', { x: x0 + w / 2, y: stripTop + PLOT.strip / 2 }, step.name));
      }),
      duration() > allowed && h('text', { class: 'too-late-label', x: scaleX(allowed) + 5, y: PLOT.top + 6 }, `past ${allowed} s`),
      h('g', { class: 'crosshair' }), h('g', { class: 'playhead' },
        h('path', { d: `M0 ${PLOT.top - 2}V${stripTop + PLOT.strip}` }), h('path', { class: 'playhead-top', d: `M-5 ${PLOT.top - 6}H5V${PLOT.top - 2}L0 ${PLOT.top + 3}L-5 ${PLOT.top - 2}Z` })));
    drawPlayhead();
    drawHover();
  }

  function drawPlayhead() {
    const head = frame && frame.querySelector('.playhead');
    if (!head) return;
    head.setAttribute('transform', `translate(${scaleX(seconds).toFixed(2)} 0)`);
    const track = frame.querySelector('.scrub');
    track.setAttribute('aria-valuenow', seconds.toFixed(2));
    track.setAttribute('aria-valuetext', `${fixed(seconds, 1)} seconds`);
    drawReadout();
  }

  function drawHover() {
    const cross = frame.querySelector('.crosshair');
    const tip = frame.querySelector('.graph-tip');
    if (!cross) return;
    const show = hover !== null && !scrubbing && duration() > 0;
    tip.hidden = !show;
    render(cross, show && h('path', { d: `M${scaleX(hover)} ${PLOT.top}V${PLOT.top + PLOT.height}` }));
    if (!show) return;
    const at = SV.simulator.sampleAt(state.sim.trace, hover);
    const step = state.project.steps[at.step];
    const limit = state.sim.trace.limit[at.index];
    render(tip,
      h('b', null, `${fixed(at.speed, 2)} m/s`),
      isFinite(limit) && h('span', null, `limit ${num(limit, 2)} m/s`),
      h('span', null, `${fixed(hover, 2)} s${step ? `, ${step.name}` : ''}`));
    const x = scaleX(hover);
    tip.style.left = `${x}px`;
    tip.classList.toggle('left', x > width * 0.75);
  }

  function onPointer(event) {
    const x = event.clientX - frame.querySelector('.scrub').getBoundingClientRect().left;
    hover = timeAt(x);
    if (scrubbing) seek(hover);
    drawHover();
  }

  function onPress(event) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubbing = true;
    stop();
    onPointer(event);
    const strip = event.clientY - event.currentTarget.getBoundingClientRect().top > PLOT.top + PLOT.height;
    const step = strip && state.project.steps[SV.simulator.sampleAt(state.sim.trace, hover).step];
    if (step) store.select({ type: 'step', stepId: step.id });
  }

  function onKey(event) {
    const by = { ArrowRight: 0.1, ArrowLeft: -0.1, PageUp: 1, PageDown: -1 }[event.key];
    if (event.key === 'Home') seek(0);
    else if (event.key === 'End') seek(duration());
    else if (by) seek(seconds + by * (event.shiftKey ? 10 : 1));
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  // ----- setup -----

  function onStateChange(_, what) {
    if (what.project) seconds = clamp(seconds, 0, duration());
    if (what.settings) drawBar();
    if (what.project || what.selection || what.settings) drawGraph();
    if (what.project) tick();
  }

  function mount(element) {
    frame = element;
    const height = PLOT.top + PLOT.height + PLOT.gap + PLOT.strip + PLOT.axis;
    render(frame,
      h('div', { class: 'play-row' },
        h('div', { class: 'play-controls' }),
        h('div', { class: 'play-time' }),
        h('div', { class: 'play-readout' })),
      h('div', {
        class: 'scrub', role: 'slider', tabindex: '0', 'aria-label': 'Time in the auto', 'aria-valuemin': '0',
        onpointerdown: onPress, onpointermove: onPointer,
        onpointerup: () => { scrubbing = false; drawHover(); }, onpointercancel: () => { scrubbing = false; },
        onpointerleave: () => { hover = null; drawHover(); }, onkeydown: onKey,
      }, h('svg', { class: 'graph', height, width: '100%', 'aria-hidden': 'true' }), h('div', { class: 'graph-tip', hidden: true })));
    new ResizeObserver(([entry]) => {
      width = Math.max(200, entry.contentRect.width);
      if (state.sim) drawGraph();
    }).observe(frame.querySelector('.scrub'));
    store.subscribe(onStateChange);
    drawBar();
  }

  SV.playback = { mount, time, seek, toggle, stop, onTick, isPlaying: () => playing };
})(typeof window !== 'undefined' ? window : globalThis);
