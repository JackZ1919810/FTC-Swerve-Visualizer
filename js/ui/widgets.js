/* Buttons, fields and icons shared by every panel. Each one is a function that returns an h() element. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { h, cx } = SV.vdom;
  const { clamp, num, round } = SV.util;

  // ----- icons: 24 x 24, drawn with the text color -----

  const ICONS = {
    undo: 'M9 7 4.5 11.5 9 16M5 11.5h9.5a5 5 0 0 1 0 10H12',
    redo: 'm15 7 4.5 4.5L15 16M19 11.5H9.5a5 5 0 0 0 0 10H12',
    play: 'M7.5 5.2v13.6a.7.7 0 0 0 1.07.6l10.6-6.8a.7.7 0 0 0 0-1.2L8.57 4.6a.7.7 0 0 0-1.07.6Z',
    pause: 'M8 5v14M16 5v14',
    restart: 'M6 5v14M19 6.2v11.6a.6.6 0 0 1-.93.5L9.5 12.5a.6.6 0 0 1 0-1l8.57-5.8a.6.6 0 0 1 .93.5Z',
    loop: 'M17 3.5 20 6.5l-3 3M4 11.5v-1a4 4 0 0 1 4-4h12M7 20.5l-3-3 3-3M20 12.5v1a4 4 0 0 1-4 4H4',
    cursor: 'm5.5 4 13 6.6-5.7 1.9-2.4 5.6Z',
    path: 'M4.8 19.2C9 19.2 8 12 12 12s3-7.2 7.2-7.2M6.6 19.2a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0ZM21 4.8a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0Z',
    target: 'M12 3v4M12 17v4M3 12h4M17 12h4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
    ruler: 'm3.5 15.5 12-12 5 5-12 12ZM7 12l2 2M10 9l2.6 2.6M13 6l2 2',
    eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    grid: 'M4 4h16v16H4ZM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16',
    magnet: 'M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0ZM5 8h4M15 8h4',
    rotate: 'M20 4v5h-5M19.4 9A8 8 0 1 0 20 14',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    sun: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
    moon: 'M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2Z',
    help: 'M9.3 9.2a2.8 2.8 0 1 1 4.2 2.5c-1 .6-1.5 1-1.5 2.1M12 17v.1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    download: 'M12 4v11M7.5 11 12 15.5 16.5 11M4.5 19.5h15',
    upload: 'M12 15.5v-11M7.5 8.5 12 4l4.5 4.5M4.5 19.5h15',
    copy: 'M9 9h11v11H9ZM5 15H4V4h11v1',
    trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5',
    chevron: 'm7 10 5 5 5-5',
    right: 'm10 7 5 5-5 5',
    close: 'M6 6l12 12M18 6 6 18',
    check: 'm5 12.5 4.5 4.5L19 7.5',
    alert: 'M12 9.5v4M12 16.7v.1M10.7 4.3 2.9 17.8a1.5 1.5 0 0 0 1.3 2.2h15.6a1.5 1.5 0 0 0 1.3-2.2L13.3 4.3a1.5 1.5 0 0 0-2.6 0Z',
    error: 'M12 7.5v5M12 16v.1M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3Z',
    info: 'M12 11v5.5M12 7.6v.1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    robot: 'M4 4h16v16H4ZM7.2 6.8h2.4v4H7.2ZM14.4 6.8h2.4v4h-2.4ZM7.2 13.2h2.4v4H7.2ZM14.4 13.2h2.4v4h-2.4Z',
    code: 'm8 8-4 4 4 4M16 8l4 4-4 4M13.5 5.5l-3 13',
    clock: 'M12 7v5.2l3.3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    bolt: 'M13 3 5 13.5h5.5L10 21l8.5-11H13Z',
    grip: 'M9.5 6v.1M14.5 6v.1M9.5 12v.1M14.5 12v.1M9.5 18v.1M14.5 18v.1',
    flag: 'M6 21V4M6 4.5h11l-2.3 3.7L17 12H6',
    mirror: 'M12 3v18M8.5 7.5 3.5 17h5ZM15.5 7.5l5 9.5h-5Z',
    file: 'M6 3.5h8l4.5 4.5v12.5H6ZM14 3.5V8h4.5',
    folder: 'M3.5 6.5h6l2 2.5h9v10h-17Z',
    image: 'M4 5h16v14H4ZM4 16l4.5-4.5 4 4L15 13l5 4.5M15.5 9.5v.1',
    lock: 'm6 6 4 4M18 6l-4 4M6 18l4-4M18 18l-4-4',
    lines: 'M4 6h16M4 12h16M4 18h10',
    more: 'M6 12v.1M12 12v.1M18 12v.1',
  };
  const FILLED = new Set(['play', 'cursor', 'restart']);

  const icon = (name, extra) => h('svg', {
    viewBox: '0 0 24 24', class: cx('icon', FILLED.has(name) && 'filled', extra), 'aria-hidden': 'true',
  }, h('path', { d: ICONS[name] }));

  // ----- buttons -----

  /** button({icon, label, onclick, kind, title, ...}). Without a label, the title names it for screen readers. */
  function button({ icon: name, label, kind, title, class: extra, ...rest }) {
    return h('button', {
      type: 'button', class: cx('button', kind, !label && 'icon-only', extra), title, 'aria-label': label ? undefined : title, ...rest,
    }, name && icon(name), label && h('span', null, label));
  }

  /** A row of choices where one is active: options = [{value, label, icon, title}]. */
  function segmented({ value, options, onChange, label, class: extra }) {
    return h('div', { class: cx('segmented', extra), role: 'radiogroup', 'aria-label': label }, options.map((o) => h('button', {
      type: 'button', key: String(o.value), role: 'radio', 'aria-checked': String(o.value === value),
      class: cx(o.value === value && 'active', o.class), title: o.title,
      onclick: () => { if (o.value !== value) onChange(o.value); },
    }, o.icon && icon(o.icon), o.label && h('span', null, o.label))));
  }

  function toggle({ value, label, hint, onChange, disabled }) {
    return h('label', { class: cx('toggle', disabled && 'disabled') },
      h('input', { type: 'checkbox', role: 'switch', checked: value, disabled, onchange: (e) => onChange(e.target.checked) }),
      h('span', { class: 'track' }),
      h('span', { class: 'toggle-text' }, label, hint && h('small', null, hint)));
  }

  function selectField({ value, options, onChange, label, title, class: extra }) {
    return h('span', { class: cx('select', extra) },
      h('select', { value, title, 'aria-label': label, onchange: (e) => onChange(e.target.value) },
        options.map((o) => h('option', { key: o.value, value: o.value }, o.label))),
      icon('chevron'));
  }

  // ----- fields -----

  /** Set while someone types, so rendering doesn't replace their text (vdom.js checks it). */
  const typing = (el, on) => { el.svTyping = on; };

  /**
   * Number with live updates. Takes calculations ("72 - 6.25"), arrow keys change it by `step` (Shift: ten times,
   * Alt: a tenth). onChange(value) gets numbers between min and max, or null for an empty field when `empty` is set.
   */
  function numberField({ value, onChange, digits = 3, min = -Infinity, max = Infinity, step = 1, unit, label, title, empty, disabled, class: extra, wrap }) {
    const show = (v) => (v === null || v === undefined ? '' : num(v, digits));
    const legal = (v) => (wrap ? wrap(v) : clamp(v, min, max));
    const send = (v) => { if (v !== value) onChange(v); };
    return h('span', { class: cx('number', disabled && 'disabled', extra), title },
      h('input', {
        type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false',
        'aria-label': label || title, placeholder: empty, value: show(value), disabled,
        onfocus: (e) => {
          e.target.svBefore = value;
          e.target.select();
        },
        oninput: (e) => {
          typing(e.target, true);
          const text = e.target.value.trim();
          if (text === '' && empty !== undefined) return send(null);
          const typed = SV.expression.evaluate(text);
          if (typed !== null) send(legal(typed));
        },
        onblur: (e) => {
          typing(e.target, false);
          e.target.value = show(value);
        },
        onkeydown: (e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const by = step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
            const typed = SV.expression.evaluate(e.target.value);
            const next = legal(round((typed === null ? value || 0 : typed) + by, digits));
            typing(e.target, false);
            e.target.value = show(next);
            send(next);
          } else if (e.key === 'Enter') {
            typing(e.target, false);
            e.target.value = show(value);
            e.target.select();
          } else if (e.key === 'Escape') {
            typing(e.target, false);
            if (e.target.svBefore !== undefined) send(e.target.svBefore);
            e.target.value = show(e.target.svBefore);
            e.target.blur();
          }
        },
      }),
      unit && h('span', { class: 'unit' }, unit));
  }

  function textField({ value, onChange, label, placeholder, class: extra, maxlength = 80, pattern, list }) {
    return h('input', {
      type: 'text', class: cx('text', extra), value, placeholder, maxlength, 'aria-label': label, autocomplete: 'off', spellcheck: 'false', list,
      oninput: (e) => {
        typing(e.target, true);
        if (!pattern || pattern.test(e.target.value)) onChange(e.target.value);
        e.target.classList.toggle('bad', !!pattern && !pattern.test(e.target.value));
      },
      onblur: (e) => {
        typing(e.target, false);
        e.target.classList.remove('bad');
        e.target.value = value;
      },
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); },
    });
  }

  // ----- layout -----

  /** A titled block in a side panel. */
  const section = (title, props, ...children) => h('section', { class: cx('section', props && props.class) },
    title && h('header', null, h('h3', null, title), props && props.tools), children);

  const row = (label, ...fields) => h('div', { class: 'row' }, h('span', { class: 'row-label' }, label), h('div', { class: 'row-fields' }, fields));

  const LEVELS = { error: { icon: 'error', name: 'Problem' }, warn: { icon: 'alert', name: 'Warning' }, info: { icon: 'info', name: 'Note' } };
  const levelIcon = (level) => h('span', { class: cx('level', level), title: LEVELS[level].name }, icon(LEVELS[level].icon));

  SV.widgets = { icon, button, segmented, toggle, selectField, numberField, textField, section, row, levelIcon };
})(typeof window !== 'undefined' ? window : globalThis);
