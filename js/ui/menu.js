/* Popup menus, short messages at the bottom of the page, copying and downloading. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { h, render, cx } = SV.vdom;
  const { icon } = SV.widgets;

  // ----- menus -----

  let current = null;

  /** Shows whatever content() returns at x, y (page pixels). Options: right = x is the right edge, class, columns. */
  function popup(x, y, content, options) {
    close();
    const el = document.createElement('div');
    el.className = cx('menu', options.class);
    el.setAttribute('role', 'menu');
    (document.querySelector('dialog[open]') || document.body).append(el);
    current = { el, content, before: document.activeElement, columns: options.columns || 1 };
    render(el, content());
    const box = el.getBoundingClientRect();
    const left = options.right ? x - box.width : x;
    el.style.left = `${Math.max(8, Math.min(left, innerWidth - box.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y, innerHeight - box.height - 8))}px`;
    const first = el.querySelector('button.active') || el.querySelector('button:not(:disabled)');
    if (first) first.focus({ preventScroll: true });
  }

  /**
   * open(x, y, items, {right, keep})
   *   items   [{label, icon, hint, checked, danger, disabled, onclick}], null = a line; or a function that returns them
   *   keep    stays open after a click (for lists of switches)
   */
  function open(x, y, items, options) {
    const { keep, right } = options || {};
    const entry = (item) => h('button', {
      type: 'button', role: item.checked === undefined ? 'menuitem' : 'menuitemcheckbox', disabled: item.disabled,
      'aria-checked': item.checked === undefined ? undefined : String(!!item.checked), class: cx(item.danger && 'danger'),
      onclick: () => {
        if (!keep) close();
        item.onclick();
        if (keep && current) render(current.el, current.content());
      },
    }, item.checked !== undefined ? h('span', { class: 'tick' }, item.checked && icon('check')) : item.icon && icon(item.icon),
    h('span', { class: 'menu-label' }, item.label), item.hint && h('kbd', null, item.hint));
    popup(x, y, () => (typeof items === 'function' ? items() : items).map((item) => (item === null ? h('hr') : entry(item))), { right });
  }

  /** The path colors. */
  function colors(x, y, active, onPick) {
    popup(x, y, () => SV.project.COLORS.map((color, i) => h('button', {
      type: 'button', role: 'menuitemradio', 'aria-checked': String(color === active), 'aria-label': `Color ${i + 1}`,
      class: cx('color', color === active && 'active'), style: { '--color': color },
      onclick: () => {
        close();
        onPick(color);
      },
    }, color === active && icon('check'))), { class: 'colors', columns: 4 });
  }

  function close() {
    if (!current) return;
    const { el, before } = current;
    const hadFocus = el.contains(document.activeElement);
    current = null;
    el.remove();
    if (hadFocus && before && before.isConnected) before.focus({ preventScroll: true });
  }

  const isOpen = () => current !== null;

  addEventListener('pointerdown', (event) => { if (current && !current.el.contains(event.target)) close(); }, true);
  addEventListener('resize', close);
  addEventListener('blur', close);
  addEventListener('keydown', (event) => {
    if (!current) return;
    const { columns } = current;
    const by = { ArrowDown: columns, ArrowUp: -columns, ArrowRight: columns > 1 && 1, ArrowLeft: columns > 1 && -1 }[event.key];
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    } else if (by) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const buttons = [...current.el.querySelectorAll('button:not(:disabled)')];
      const at = buttons.indexOf(document.activeElement);
      buttons[(at + by + buttons.length) % buttons.length].focus();
    }
  }, true);

  // ----- messages -----

  const bubble = document.getElementById('toast');
  let toastTimer = null;

  /** A short message; {undo: true} adds an Undo button. */
  function toast(text, options) {
    const el = bubble;
    const home = document.querySelector('dialog[open]') || document.body;   // an open dialog covers everything outside it
    if (el.parentNode !== home) home.append(el);
    render(el, h('span', null, text), options && options.undo && h('button', {
      type: 'button', onclick: () => {
        el.classList.remove('show');
        SV.store.undo();
      },
    }, 'Undo'));
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
  }

  // ----- clipboard and files -----

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      // no clipboard access, for example when the page was opened from a folder
      const area = document.createElement('textarea');
      area.value = text;
      (document.querySelector('dialog[open]') || document.body).append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (!ok) return toast('The browser did not allow copying.');
    }
    return toast('Copied');
  }

  function download(name, content, type) {
    const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  /** Lets the user pick a file; resolves with a File, or null if they cancel. */
  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.addEventListener('change', () => resolve(input.files[0] || null));
      input.addEventListener('cancel', () => resolve(null));
      input.click();
    });
  }

  SV.menu = { open, colors, close, isOpen, toast, copy, download, pickFile };
})(typeof window !== 'undefined' ? window : globalThis);
