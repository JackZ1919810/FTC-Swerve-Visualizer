/*
 * What is open right now: the project, its simulation, the selection and the view settings, with undo and autosave.
 * Views read SV.store.state and change it only through the functions here.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { clone, uid } = SV.util;

  // ----- this browser's storage (never sent anywhere) -----

  const PREFIX = 'swerve-visualizer/';

  const storage = {
    get(key) {
      try {
        return JSON.parse(localStorage.getItem(PREFIX + key));
      } catch (error) {
        return null;    // blocked or damaged: same as nothing saved
      }
    },
    /** false if the browser refused (full, or storage is turned off). */
    set(key, value) {
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify(value));
        return true;
      } catch (error) {
        return false;
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(PREFIX + key);
      } catch (error) { /* nothing to remove */ }
    },
  };

  // ----- state -----

  const DEFAULT_SETTINGS = {
    theme: 'auto',          // 'auto' | 'dark' | 'light'
    rotation: 90,           // view: 90 = audience at the bottom
    snap: 0.5,              // inches, 0 = off
    grid: true,
    labels: true,
    obstacles: false,
    sweep: false,
    lookahead: true,
    plan: true,
    rate: 1,
    loop: false,
    bothAlliances: false,   // export dialog
  };

  const state = {
    id: null,               // of the auto in this browser's library
    project: null,
    sim: null,
    checks: [],
    selection: { type: 'project' },
    tool: 'select',         // 'select' | 'path' | 'pid' | 'ruler'
    settings: { ...DEFAULT_SETTINGS, ...storage.get('settings') },
    saved: true,            // false = this browser refused to store it
    canUndo: false,
    canRedo: false,
  };

  // ----- telling the views -----

  const listeners = new Set();
  let pending = null;

  /** fn(state, changed) with changed = {project, selection, settings, tool}, at most once per frame. */
  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function changed(what) {
    if (!pending) {
      pending = {};
      if (document.hidden) setTimeout(flush, 0);
      else requestAnimationFrame(flush);
    }
    pending[what] = true;
  }

  function flush() {
    if (!pending) return;
    const what = pending;
    pending = null;
    if (what.project) {
      state.sim = SV.simulator.simulate(state.project);
      state.checks = SV.checks.run(state.project, state.sim);
      autosave();
    }
    if (what.project || what.selection) fixSelection();
    state.canUndo = undoStack.length > 0;
    state.canRedo = redoStack.length > 0;
    for (const fn of listeners) fn(state, what);
  }

  // ----- editing and undo -----

  const MERGE_MS = 1200;
  const undoStack = [];
  const redoStack = [];
  let lastKey = null;
  let lastTime = 0;
  let dragging = false;

  /** The field picture can be large, so snapshots share it instead of copying it. */
  function pack() {
    const { customField, ...rest } = state.project;
    return { text: JSON.stringify(rest), customField, selection: state.selection };
  }

  function unpack(snapshot) {
    state.project = { ...JSON.parse(snapshot.text), customField: snapshot.customField };
    state.selection = snapshot.selection;
  }

  /**
   * Edits the project: change('start', (p) => { p.start.x = 3; }).
   * Edits in a row with the same key are one undo step. key null = always a new step.
   */
  function change(key, edit) {
    const before = pack();
    edit(state.project);
    const after = pack();
    if (after.text === before.text && after.customField === before.customField) return;
    const now = Date.now();
    const sameEdit = key !== null && key === lastKey && (dragging || now - lastTime < MERGE_MS);
    if (!sameEdit) {
      undoStack.push(before);
      if (undoStack.length > 300) undoStack.shift();
    }
    redoStack.length = 0;
    lastKey = key;
    lastTime = now;
    changed('project');
  }

  /** Everything between dragStart() and dragEnd() with one key is one undo step, however long it takes. */
  function dragStart() {
    dragging = true;
    lastKey = null;
  }

  function dragEnd() {
    dragging = false;
    lastKey = null;
  }

  function travel(from, to) {
    if (!from.length) return;
    to.push(pack());
    unpack(from.pop());
    lastKey = null;
    changed('project');
    changed('selection');
  }

  const undo = () => travel(undoStack, redoStack);
  const redo = () => travel(redoStack, undoStack);

  // ----- selection -----

  /** {type: 'project'} | {type: 'start'} | {type: 'step', stepId, pointId, actionId} */
  function select(selection) {
    const a = state.selection;
    const next = selection || { type: 'project' };
    if (a.type === next.type && a.stepId === next.stepId && a.pointId === next.pointId && a.actionId === next.actionId) return;
    state.selection = next;
    if (!dragging) lastKey = null;
    changed('selection');
  }

  function fixSelection() {
    const s = state.selection;
    if (s.type !== 'step') return;
    const step = state.project.steps.find((x) => x.id === s.stepId);
    if (!step) state.selection = { type: 'project' };
    else if (s.pointId && !(step.points || []).some((p) => p.id === s.pointId)) state.selection = { type: 'step', stepId: step.id };
  }

  const selectedStep = () => (state.selection.type === 'step'
    ? state.project.steps.find((s) => s.id === state.selection.stepId) || null : null);

  const stepIndex = (id) => state.project.steps.findIndex((s) => s.id === id);

  function setTool(tool) {
    if (state.tool === tool) return;
    state.tool = tool;
    changed('tool');
  }

  function set(settings) {
    Object.assign(state.settings, settings);
    storage.set('settings', state.settings);
    changed('settings');
  }

  // ----- the library: every auto kept in this browser -----

  let saveTimer = null;

  function autosave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 300);
  }

  function saveNow() {
    clearTimeout(saveTimer);
    if (!state.project) return;
    const { id, project } = state;
    const ok = storage.set(`auto/${id}`, project);
    if (ok) {
      const entry = { id, name: project.name, alliance: project.alliance, field: project.field, saved: Date.now() };
      storage.set('autos', [entry, ...library().filter((a) => a.id !== id)]);
      storage.set('last', id);
    }
    if (ok !== state.saved) {
      state.saved = ok;
      changed('settings');
    }
  }

  const library = () => (Array.isArray(storage.get('autos')) ? storage.get('autos').filter((a) => a && a.id) : []);

  /** Shows a project. Without an id it becomes a new entry in the library. */
  function open(project, id) {
    saveNow();
    state.id = id || uid('auto-') + Date.now().toString(36);
    state.project = project;
    state.selection = { type: 'project' };
    state.tool = 'select';
    undoStack.length = 0;
    redoStack.length = 0;
    lastKey = null;
    for (const what of ['project', 'selection', 'tool']) changed(what);
  }

  /** Opens an auto from the library. false if it is gone or damaged. */
  function openSaved(id) {
    try {
      open(SV.project.read(storage.get(`auto/${id}`)), id);
      return true;
    } catch (error) {
      return false;
    }
  }

  function removeSaved(id) {
    storage.remove(`auto/${id}`);
    storage.set('autos', library().filter((a) => a.id !== id));
  }

  // ----- the robot new autos start with -----

  function newProject() {
    const project = SV.project.emptyProject();
    const robot = storage.get('robot');
    if (robot) {
      project.robot = SV.project.readRobot(robot);
      const field = SV.fields.get(project.field);
      if (field.starts.length) project.start = SV.fields.startPose(field, field.starts[0], project.alliance, project.robot);
    }
    const code = storage.get('code');
    if (code) project.code = SV.project.read({ ...project, code }).code;
    return project;
  }

  const rememberRobot = () => storage.set('robot', state.project.robot);
  const rememberCode = () => {
    const { className, ...rest } = state.project.code;
    storage.set('code', rest);
  };

  addEventListener('pagehide', saveNow);

  SV.store = {
    state, storage, subscribe, flush, change, dragStart, dragEnd, undo, redo, select, selectedStep, stepIndex, setTool, set,
    library, open, openSaved, removeSaved, saveNow, newProject, rememberRobot, rememberCode, clone,
  };
})(typeof window !== 'undefined' ? window : globalThis);
