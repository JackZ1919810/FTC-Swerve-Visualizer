/*
 * A very small virtual DOM. h() describes elements, render() changes only what is different, so a field keeps its
 * focus and its text while the rest of the panel updates around it.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const SVG = 'http://www.w3.org/2000/svg';

  /** Properties that must be set on the element itself, not as attributes. */
  const DIRECT = new Set(['value', 'checked', 'disabled', 'selected', 'open', 'indeterminate']);

  /**
   * h('button', {class: 'x', onclick: fn}, 'Text', child, [children], condition && child)
   *   key    keeps the element when its position among its siblings changes; unique among them, null = none
   *   ref    called once with the element after it was created
   *   style  text or an object like {color: 'red', '--x': '3px'}
   */
  function h(tag, props, ...children) {
    let p = props || {};
    if (p.style && typeof p.style === 'object') {
      p = { ...p, style: Object.entries(p.style).map(([name, value]) => `${name}:${value}`).join(';') };
    }
    return { tag, props: p, key: p.key === null ? undefined : p.key, children: flatten(children, []) };
  }

  function flatten(children, out) {
    for (const child of children) {
      if (child === null || child === undefined || child === true || child === false) continue;
      if (Array.isArray(child)) flatten(child, out);
      else out.push(typeof child === 'object' ? child : { tag: '#text', text: String(child) });
    }
    return out;
  }

  /** Makes the container hold exactly these children. */
  function render(container, ...children) {
    patchChildren(container, flatten(children, []), container.namespaceURI === SVG);
  }

  function patchChildren(parent, wanted, svg) {
    const before = parent.svNodes || [];
    const keyed = new Map();
    const loose = [];
    for (const node of before) {
      if (node.vnode.key === undefined) loose.push(node);
      else keyed.set(node.vnode.key, node);
    }

    let cursor = 0;
    const reused = new Set();
    const after = wanted.map((vnode) => {
      let node;
      if (vnode.key !== undefined) {
        node = keyed.get(vnode.key);
        if (node && (node.vnode.tag !== vnode.tag || reused.has(node))) node = undefined;
      } else {
        const at = loose.findIndex((n, i) => i >= cursor && n.vnode.tag === vnode.tag);
        if (at >= 0) {
          node = loose[at];
          cursor = at + 1;
        }
      }
      if (!node) return { vnode, el: create(vnode, svg) };
      reused.add(node);
      patch(node.el, node.vnode, vnode, svg);
      return { vnode, el: node.el };
    });

    for (const node of before) if (!reused.has(node)) node.el.remove();
    let place = parent.firstChild;
    for (const { el } of after) {
      if (el === place) place = place.nextSibling;
      else parent.insertBefore(el, place);
    }
    parent.svNodes = after;
  }

  function create(vnode, svg) {
    if (vnode.tag === '#text') return document.createTextNode(vnode.text);
    const isSvg = svg || vnode.tag === 'svg';
    const el = isSvg ? document.createElementNS(SVG, vnode.tag) : document.createElement(vnode.tag);
    patchChildren(el, vnode.children, isSvg);
    setProps(el, {}, vnode.props);
    if (vnode.props.ref) vnode.props.ref(el);
    return el;
  }

  function patch(el, before, after, svg) {
    if (after.tag === '#text') {
      if (before.text !== after.text) el.nodeValue = after.text;
      return;
    }
    patchChildren(el, after.children, svg || after.tag === 'svg');   // first: a select needs its options
    setProps(el, before.props, after.props);
  }

  function setProps(el, before, after) {
    for (const name in before) if (!(name in after)) setProp(el, name, undefined);
    for (const name in after) {
      if (DIRECT.has(name) || before[name] !== after[name]) setProp(el, name, after[name]);
    }
  }

  function setProp(el, name, value) {
    if (name === 'key' || name === 'ref') return;
    if (name.startsWith('on')) {
      listen(el, name.slice(2), value);
    } else if (DIRECT.has(name)) {
      if (name === 'value' && el.svTyping) return;     // widgets.js: someone is typing here
      const next = value === undefined || value === null ? (name === 'value' ? '' : false) : value;
      if (el[name] !== next) el[name] = next;
    } else if (value === undefined || value === null || value === false) {
      el.removeAttribute(name);
    } else {
      el.setAttribute(name, value === true ? '' : value);
    }
  }

  /** One real listener per event type; it calls whatever handler the last render gave. */
  function listen(el, type, handler) {
    if (!el.svHandlers) el.svHandlers = {};
    if (!(type in el.svHandlers)) {
      el.addEventListener(type, (event) => {
        const current = el.svHandlers[type];
        if (current) current.call(el, event);
      });
    }
    el.svHandlers[type] = handler;
  }

  /** Joins the class names that are set: cx('row', selected && 'selected') */
  const cx = (...names) => names.filter(Boolean).join(' ');

  SV.vdom = { h, render, cx };
})(typeof window !== 'undefined' ? window : globalThis);
