/*
 * The project: one auto plus the robot it is for. Saved as JSON.
 *
 * Field positions are inches from the field center and degrees CCW from +X, like Pose2d.fromInches in the robot
 * code. Speeds and controller numbers keep the units of DrivetrainConstants.java (meters, seconds).
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { IN, RAD, clamp, normDeg, round, uid, clone, finite } = SV.util;

  const APP_ID = 'ftc-swerve-visualizer';
  const FORMAT = 1;

  /** Path colors, in the order new steps get them. */
  const COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

  const LIMIT_KEYS = ['maxSpeed', 'lookahead', 'maxAccel', 'turnAccel'];

  // ----- defaults -----

  /** DrivetrainConstants.java of the robot this was made for. Every team changes these in the Robot dialog. */
  function defaultRobot() {
    return {
      name: 'My swerve',
      length: 12.5,          // footprint, inches
      width: 12.5,
      wheelBase: 9,          // module to module, inches
      trackWidth: 9,
      maxSpeed: 2.033,       // MAX_SPEED_MPS
      presets: [
        { id: 'PATH_SLOW', maxSpeed: 0.5, lookahead: 0.25, maxAccel: 1.0, turnAccel: 2.0 },
        { id: 'PATH_MEDIUM', maxSpeed: 1.5, lookahead: 0.40, maxAccel: 1.5, turnAccel: 5.0 },
        { id: 'PATH_FAST', maxSpeed: 1.7, lookahead: 0.50, maxAccel: 2.2, turnAccel: 6.0 },
        { id: 'PATH_MAX', maxSpeed: 2.0, lookahead: 0.55, maxAccel: 3.0, turnAccel: 7.0 },
      ],
      defaults: { maxSpeed: 0.5, lookahead: 0.25, maxAccel: 1.0, turnAccel: 2.0 },   // PATH_MAX_SPEED, ...
      handoff: 0.10,         // PATH_HANDOFF
      settleSpeed: 0.05,     // SETTLE_SPEED
      settleTurnRate: 0.1,   // SETTLE_TURN_RATE
      gains: defaultGains(), // autoPIDConstants
      steer: { kP: 0.4, kI: 0, kD: 0.01 },
      sim: {
        loopMs: 20,          // time per loop
        driveResponse: 0.10, // s for the wheels to reach 63 % of a new speed
        grip: 9,             // m/s^2 before the wheels slip
        steerSpeed: 600,     // deg/s, fastest a module turns
        steerFullPower: 0.35, // servo power that already gives that speed
      },
    };
  }

  function defaultGains() {
    return {
      translation: { kP: 6.5, kI: 0, kD: 0.3, tolerance: 0.03 },   // tolerance in m
      rotation: { kP: 7, kI: 0, kD: 0.2, tolerance: 3 },           // tolerance in deg
    };
  }

  function defaultCode() {
    return {
      library: 'v1',         // 'v1' = NextFTC 1.x, 'v2' = NextFTC Suite 0.4+
      packageName: 'org.firstinspires.ftc.teamcode.autonomous',
      codePackage: 'org.firstinspires.ftc.teamcode',
      robotClass: 'Robot',   // v2: the class that implements NextRobot
      className: '',         // empty = from the project name
      group: '',
      teleOp: '',            // preselected TeleOp
      savePose: true,        // PoseStorage hand-off to TeleOp
    };
  }

  function emptyProject(fieldId) {
    const field = SV.fields.get(fieldId || SV.fields.defaultId);
    const project = {
      app: APP_ID,
      version: FORMAT,
      name: 'New auto',
      field: field.id,
      customField: null,
      alliance: 'blue',
      start: { x: 0, y: 0, heading: 0 },
      steps: [],
      robot: defaultRobot(),
      code: defaultCode(),
    };
    const preset = field.starts && field.starts[0];
    if (preset) project.start = SV.fields.startPose(field, preset, 'blue', project.robot);
    return project;
  }

  // ----- steps -----

  const makePoint = (x, y, heading) => ({ id: uid('p'), x: round(x, 3), y: round(y, 3), heading: round(normDeg(heading), 2) });

  function nextColor(project) {
    const used = project.steps.filter((s) => s.type === 'drive').length;
    return COLORS[used % COLORS.length];
  }

  /** "Path 3": the lowest number that isn't taken. Two actions with one name would share a method in the export. */
  function nextName(project, word) {
    const names = new Set(project.steps.flatMap((s) => [s.name, ...(s.actions || []).map((a) => a.name)]));
    let n = 1;
    while (names.has(`${word} ${n}`)) n += 1;
    return `${word} ${n}`;
  }

  function makeDrive(project, controller, points) {
    return {
      id: uid('s'),
      type: 'drive',
      name: nextName(project, controller === 'pid' ? 'Move' : 'Path'),
      color: nextColor(project),
      controller,                                  // 'pursuit' = FollowPath, 'pid' = PIDToPosition
      points,
      limits: { preset: preferredPreset(project.robot) },
      gains: null,                                 // null = the robot's autoPIDConstants
      timeout: null,                               // endAfter, seconds
      actions: [],                                 // subsystem actions that run while driving
      endWhen: 'all',                              // 'all' = ParallelGroup, 'drive' = ParallelDeadlineGroup
    };
  }

  function preferredPreset(robot) {
    const medium = robot.presets.find((p) => p.id === 'PATH_MEDIUM');
    return (medium || robot.presets[0] || { id: 'DEFAULT' }).id;
  }

  const makeAction = (name, seconds) => ({ id: uid('s'), type: 'action', name, seconds, timeout: null, lock: false });

  const makeWait = (seconds) => ({
    id: uid('s'), type: 'wait', name: 'Wait', mode: 'time', seconds, condition: '', timeout: null, lock: false,
  });

  const makeSideAction = (name, seconds) => ({
    id: uid('a'), name, seconds, trigger: 'time', delay: 0, pointId: null, radius: 6,
  });

  /** Cuts a path in two at one of its waypoints. Returns the id of the second part, a path of its own. */
  function splitPath(project, stepId, pointId) {
    const index = project.steps.findIndex((s) => s.id === stepId);
    const step = project.steps[index];
    const last = step.points[step.points.length - 1].id;
    const later = step.points.slice(step.points.findIndex((p) => p.id === pointId) + 1);
    const startsLater = (action) => action.trigger === 'near' && later.some((p) => p.id === (action.pointId || last));
    const rest = Object.assign(makeDrive(project, step.controller, later), {
      limits: clone(step.limits), timeout: step.timeout, endWhen: step.endWhen, actions: step.actions.filter(startsLater),
    });
    step.points = step.points.filter((p) => !later.includes(p));
    step.actions = step.actions.filter((a) => !startsLater(a));
    project.steps.splice(index + 1, 0, rest);
    return rest.id;
  }

  // ----- limits and constants -----

  /** The four FollowPath numbers a drive step uses. */
  function limitsOf(step, robot) {
    const id = step.limits.preset;
    if (id === 'CUSTOM') return pick(step.limits, robot.defaults);
    if (id === 'DEFAULT') return pick(robot.defaults, robot.defaults);
    const preset = robot.presets.find((p) => p.id === id);
    return pick(preset || robot.defaults, robot.defaults);
  }

  function pick(from, fallback) {
    const out = {};
    for (const key of LIMIT_KEYS) out[key] = finite(from[key], fallback[key]);
    return out;
  }

  /** PATH_MEDIUM -> "Medium" */
  function presetName(id) {
    if (id === 'DEFAULT') return 'Default';
    if (id === 'CUSTOM') return 'Custom';
    const words = id.replace(/^PATH_/, '').toLowerCase().split('_').filter(Boolean);
    const text = words.join(' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  const gainsInRadians = (gains) => ({
    translation: { ...gains.translation },
    rotation: { ...gains.rotation, tolerance: gains.rotation.tolerance * RAD },
  });

  /** The robot in the units of the robot code. */
  function robotConstants(robot) {
    return {
      wheelBase: robot.wheelBase * IN,
      trackWidth: robot.trackWidth * IN,
      maxSpeed: robot.maxSpeed,
      handoff: robot.handoff,
      settleSpeed: robot.settleSpeed,
      settleTurnRate: robot.settleTurnRate,
      gains: gainsInRadians(robot.gains),
      steer: robot.steer,
      driveWriteTolerance: 0.005,
      steerWriteTolerance: 0.005,
    };
  }

  /** Field pose in inches and degrees -> meters and radians, like Pose2d.fromInches. */
  const toMeters = (p) => ({ x: p.x * IN, y: p.y * IN, heading: SV.robotCode.normalize(p.heading * RAD) });

  // ----- alliances -----

  const other = (alliance) => (alliance === 'red' ? 'blue' : 'red');

  /** Swaps Red and Blue in a name, keeping the capitalization. */
  function swapAlliance(text) {
    const map = { red: 'blue', blue: 'red', Red: 'Blue', Blue: 'Red', RED: 'BLUE', BLUE: 'RED' };
    return text.replace(/Red|Blue|RED|BLUE|\bred\b|\bblue\b/g, (word) => map[word]);
  }

  /** The same auto for the other alliance. */
  function mirrored(project) {
    const field = SV.fields.get(project.field);
    const flip = (p) => {
      const m = SV.geometry.mirrorPose(p, field.mirror);
      return { ...m, x: round(m.x, 4), y: round(m.y, 4), heading: round(m.heading, 4) };
    };
    const copy = clone(project);
    copy.alliance = other(project.alliance);
    copy.name = swapAlliance(project.name);
    copy.code.className = swapAlliance(project.code.className);
    copy.start = flip(copy.start);
    for (const step of copy.steps) if (step.points) step.points = step.points.map(flip);
    return copy;
  }

  // ----- loading: keep only what we know, repair what is missing -----

  const text = (value, fallback, max) => (typeof value === 'string' ? value.slice(0, max || 80) : fallback);
  const oneOf = (value, options, fallback) => (options.includes(value) ? value : fallback);
  const list = (value) => (Array.isArray(value) ? value : []);
  const object = (value) => (value && typeof value === 'object' ? value : {});

  /** The value if it is text of this form. pattern.test() alone would also accept a missing value, as "undefined". */
  const matching = (value, pattern, fallback) => (typeof value === 'string' && pattern.test(value) ? value : fallback);
  const JAVA_NAME = /^[A-Za-z_]\w*$/;
  const JAVA_PACKAGE = /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/;
  const seconds = (value, fallback) => {
    const n = finite(value, null);
    return n === null ? fallback : clamp(n, 0, 120);
  };
  const positive = (value, fallback, low, high) => clamp(finite(value, fallback), low, high);

  function readPose(value, fallback) {
    const v = object(value);
    return {
      x: clamp(finite(v.x, fallback.x), -200, 200),
      y: clamp(finite(v.y, fallback.y), -200, 200),
      heading: normDeg(finite(v.heading, fallback.heading)),
    };
  }

  const readPoint = (value) => {
    const v = object(value);
    return { id: text(v.id, '', 40) || uid('p'), ...readPose(v, { x: 0, y: 0, heading: 0 }) };
  };

  function readGains(value) {
    const d = defaultGains();
    const v = object(value);
    const part = (from, base, maxTolerance) => {
      const f = object(from);
      return {
        kP: positive(f.kP, base.kP, 0, 1000),
        kI: positive(f.kI, base.kI, 0, 1000),
        kD: positive(f.kD, base.kD, 0, 1000),
        tolerance: positive(f.tolerance, base.tolerance, 0.0001, maxTolerance),
      };
    };
    return { translation: part(v.translation, d.translation, 1), rotation: part(v.rotation, d.rotation, 90) };
  }

  function readRobot(value) {
    const d = defaultRobot();
    const v = object(value);
    const sim = object(v.sim);
    const steer = object(v.steer);
    const limits = (from, base) => {
      const f = object(from);
      return {
        maxSpeed: positive(f.maxSpeed, base.maxSpeed, 0.01, 10),
        lookahead: positive(f.lookahead, base.lookahead, 0.01, 5),
        maxAccel: positive(f.maxAccel, base.maxAccel, 0.01, 50),
        turnAccel: positive(f.turnAccel, base.turnAccel, 0.01, 50),
      };
    };
    const presets = list(v.presets)
      .filter((p) => p && matching(p.id, JAVA_NAME, null) && p.id !== 'DEFAULT' && p.id !== 'CUSTOM')
      .slice(0, 20)
      .map((p) => ({ id: p.id, ...limits(p, d.defaults) }));
    return {
      name: text(v.name, d.name),
      length: positive(v.length, d.length, 4, 36),
      width: positive(v.width, d.width, 4, 36),
      wheelBase: positive(v.wheelBase, d.wheelBase, 2, 36),
      trackWidth: positive(v.trackWidth, d.trackWidth, 2, 36),
      maxSpeed: positive(v.maxSpeed, d.maxSpeed, 0.1, 10),
      presets: Array.isArray(v.presets) ? presets : d.presets,
      defaults: limits(v.defaults, d.defaults),
      handoff: positive(v.handoff, d.handoff, 0.001, 2),
      settleSpeed: positive(v.settleSpeed, d.settleSpeed, 0.001, 5),
      settleTurnRate: positive(v.settleTurnRate, d.settleTurnRate, 0.001, 20),
      gains: readGains(v.gains),
      steer: {
        kP: positive(steer.kP, d.steer.kP, 0, 100),
        kI: positive(steer.kI, d.steer.kI, 0, 100),
        kD: positive(steer.kD, d.steer.kD, 0, 100),
      },
      sim: {
        loopMs: positive(sim.loopMs, d.sim.loopMs, 2, 100),
        driveResponse: positive(sim.driveResponse, d.sim.driveResponse, 0.01, 2),
        grip: positive(sim.grip, d.sim.grip, 0.5, 50),
        steerSpeed: positive(sim.steerSpeed, d.sim.steerSpeed, 30, 5000),
        steerFullPower: positive(sim.steerFullPower, d.sim.steerFullPower, 0.05, 1),
      },
    };
  }

  function readStep(value, robot) {
    const v = object(value);
    const base = { id: text(v.id, '', 40) || uid('s') };
    if (v.type === 'drive') {
      const points = list(v.points).slice(0, 200).map(readPoint);
      if (!points.length) return null;
      const controller = oneOf(v.controller, ['pursuit', 'pid'], 'pursuit');
      const limits = object(v.limits);
      const known = ['DEFAULT', 'CUSTOM', ...robot.presets.map((p) => p.id)];
      const preset = oneOf(limits.preset, known, 'CUSTOM');
      return {
        ...base,
        type: 'drive',
        name: text(v.name, 'Path'),
        color: matching(v.color, /^#[0-9a-fA-F]{6}$/, COLORS[0]),
        controller,
        points: controller === 'pid' ? points.slice(-1) : points,
        limits: preset === 'CUSTOM' ? { preset, ...pick(limits, robot.defaults) } : { preset },
        gains: v.gains ? readGains(v.gains) : null,
        timeout: seconds(v.timeout, null),
        actions: list(v.actions).slice(0, 20).map((a) => {
          const o = object(a);
          return {
            id: text(o.id, '', 40) || uid('a'),
            name: text(o.name, 'Action'),
            seconds: seconds(o.seconds, 0),
            trigger: oneOf(o.trigger, ['time', 'near'], 'time'),
            delay: seconds(o.delay, 0),
            pointId: points.some((p) => p.id === o.pointId) ? o.pointId : null,
            radius: positive(o.radius, 6, 0.5, 72),
          };
        }),
        endWhen: oneOf(v.endWhen, ['all', 'drive'], 'all'),
      };
    }
    if (v.type === 'wait') {
      return {
        ...base,
        type: 'wait',
        name: text(v.name, 'Wait'),
        mode: oneOf(v.mode, ['time', 'condition'], 'time'),
        seconds: seconds(v.seconds, 1),
        condition: text(v.condition, ''),
        timeout: seconds(v.timeout, null),
        lock: v.lock === true,
      };
    }
    if (v.type === 'action') {
      return {
        ...base,
        type: 'action',
        name: text(v.name, 'Action'),
        seconds: seconds(v.seconds, 0),
        timeout: seconds(v.timeout, null),
        lock: v.lock === true,
      };
    }
    return null;
  }

  /** Any JSON -> a project that is safe to use. Throws if it isn't one of ours. */
  function read(value) {
    const v = object(value);
    if (v.app !== APP_ID) throw new Error('This file is not a Swerve Visualizer project.');
    if (finite(v.version, 1) > FORMAT) throw new Error('This project was saved by a newer version of the app.');

    const field = SV.fields.has(v.field) ? v.field : SV.fields.defaultId;
    const code = object(v.code);
    const d = defaultCode();
    const custom = object(v.customField);
    const robot = readRobot(v.robot);
    const project = {
      app: APP_ID,
      version: FORMAT,
      name: text(v.name, 'Auto') || 'Auto',
      field,
      customField: matching(custom.image, /^data:image\/(png|jpeg|webp);base64,/, null)
        ? { name: text(custom.name, 'Custom'), image: custom.image, turns: Math.round(positive(custom.turns, 0, 0, 3)) }
        : null,
      alliance: oneOf(v.alliance, ['red', 'blue'], 'blue'),
      start: readPose(v.start, { x: 0, y: 0, heading: 0 }),
      steps: list(v.steps).slice(0, 200).map((s) => readStep(s, robot)).filter(Boolean),
      robot,
      code: {
        library: oneOf(code.library, ['v1', 'v2'], d.library),
        packageName: matching(code.packageName, JAVA_PACKAGE, d.packageName),
        codePackage: matching(code.codePackage, JAVA_PACKAGE, d.codePackage),
        robotClass: matching(code.robotClass, JAVA_NAME, d.robotClass),
        className: matching(code.className, JAVA_NAME, ''),
        group: text(code.group, ''),
        teleOp: text(code.teleOp, ''),
        savePose: code.savePose !== false,
      },
    };
    uniqueIds(project);
    return project;
  }

  /** Selection and drag and drop go by id, so a hand-edited file must not repeat one. */
  function uniqueIds(project) {
    const seen = new Set();
    const fix = (item, prefix) => {
      if (seen.has(item.id)) item.id = uid(prefix);
      seen.add(item.id);
    };
    for (const step of project.steps) {
      fix(step, 's');
      for (const p of step.points || []) fix(p, 'p');
      for (const a of step.actions || []) fix(a, 'a');
    }
  }

  // ----- lookups -----

  /** Where the plan says the robot is before step `index`: the last target before it, or the start. */
  function poseBefore(project, index) {
    for (let i = index - 1; i >= 0; i--) {
      const step = project.steps[i];
      if (step.type === 'drive') return step.points[step.points.length - 1];
    }
    return project.start;
  }

  SV.project = {
    APP_ID, FORMAT, COLORS, LIMIT_KEYS,
    defaultRobot, defaultGains, defaultCode, emptyProject,
    makePoint, makeDrive, makeAction, makeWait, makeSideAction, nextName, splitPath,
    limitsOf, presetName, gainsInRadians, robotConstants, toMeters,
    other, swapAlliance, mirrored, read, readRobot, poseBefore,
  };
})(typeof window !== 'undefined' ? window : globalThis);
