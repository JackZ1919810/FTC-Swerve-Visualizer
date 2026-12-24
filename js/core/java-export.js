/*
 * Writes an auto as a Java OpMode, for NextFTC 1.x ('v1') or NextFTC 2 with Ivy commands ('v2').
 *
 * The drive steps are finished code for the classes in robot-code/. Everything that depends on a team's own
 * subsystems stays empty and is marked TODO: fields, setup, the component list and one small method per action.
 *
 * simulator.js builds the same command tree. Change both together; tests/java/ compares them.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { num } = SV.util;

  // ----- text that is safe inside Java -----

  /** Names are free text and may come from someone else's file, so they must not be able to end a comment. */
  const oneLine = (text) => String(text).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();
  const inComment = (text) => oneLine(text).replace(/\\/g, '/').replace(/\*\//g, '* /');
  const inString = (text) => `"${oneLine(text).replace(/["\\]/g, '\\$&')}"`;

  /** A double: 4 -> "4.0", 0.25 -> "0.25" */
  function double(value) {
    const text = num(value, 6);
    return text.includes('.') ? text : `${text}.0`;
  }

  const milliseconds = (seconds) => num(seconds * 1000, 0);
  const indent = (text, by) => text.replace(/^(?=[^\n])/gm, ' '.repeat(by));

  /** head(...) with one argument per line */
  const call = (head, args, note) => `${head}(${note ? `   // ${note}` : ''}\n${args.map((a) => indent(a, 8)).join(',\n')}\n)`;

  // ----- names -----

  const KEYWORDS = 'abstract assert boolean break byte case catch char class const continue default do double else enum extends '
    + 'false final finally float for goto if implements import instanceof int interface long native new null package private '
    + 'protected public record return short static strictfp super switch synchronized this throw throws transient true try var '
    + 'void volatile while yield';
  /** Methods of Object, of the SDK's and NextFTC's OpModes, and the ones this file writes or imports. */
  const MEMBERS = 'clone equals finalize getClass hashCode notify notifyAll toString wait '
    + 'addComponents disabledPeriodic end getComponents getRuntime idle init initLoop internalPostInitLoop internalPostLoop '
    + 'internalPreInit isStarted isStopRequested loop onInit onStartButtonPressed onStop onUpdate onWaitForStart '
    + 'opModeInInit opModeIsActive periodic resetRuntime runOpMode sleep start stop terminateOpModeNow updateTelemetry waitForStart '
    + 'deadline drive instant locked near parallel race sequential waitMs waitUntil';
  const RESERVED = new Set(`${KEYWORDS} ${MEMBERS}`.split(' '));

  const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);
  const words = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').split(/[^A-Za-z0-9]+/).filter(Boolean);

  /** "Spin up shooter" -> spinUpShooter */
  function camel(text) {
    const name = words(text).map((w, i) => {
      if (i > 0) return capital(w);
      return /^[A-Z0-9]+$/.test(w) ? w.toLowerCase() : w.charAt(0).toLowerCase() + w.slice(1);
    }).join('');
    return /^\d/.test(name) ? `action${name}` : name;
  }

  const upperSnake = (text) => words(text).map((w) => w.toUpperCase()).join('_').replace(/^(?=\d)/, '_');

  /** One Java name per thing: the same text gets the same name, different things never share one. */
  class Names {
    constructor() {
      this.taken = new Set();
      this.given = new Map();
    }

    of(kind, text, base) {
      const key = `${kind}:${base || oneLine(text)}`;
      if (!this.given.has(key)) {
        const wanted = base || kind;
        let name = RESERVED.has(wanted) ? wanted + capital(kind) : wanted;
        for (let n = 2; this.taken.has(name); n++) name = wanted + n;
        this.taken.add(name);
        this.given.set(key, name);
      }
      return this.given.get(key);
    }
  }

  // ----- imports: [group, path], {code} = the package of the robot code -----

  const ROBOT_CODE = {
    FollowPath: '{code}.commands.FollowPath',
    PIDToPosition: '{code}.commands.PIDToPosition',
    DrivetrainConstants: '{code}.constants.DrivetrainConstants',
    SwerveDrivetrain: '{code}.swerve.SwerveDrivetrain',
    Pose2d: '{code}.util.Pose2d',
    PoseStorage: '{code}.util.PoseStorage',
    Rotation2d: '{code}.util.Rotation2d',
  };

  const V1_IMPORTS = [
    { Autonomous: 'com.qualcomm.robotcore.eventloop.opmode.Autonomous' },
    ROBOT_CODE,
    {
      Command: 'dev.nextftc.core.commands.Command',
      Delay: 'dev.nextftc.core.commands.delays.Delay',
      WaitUntil: 'dev.nextftc.core.commands.delays.WaitUntil',
      ParallelDeadlineGroup: 'dev.nextftc.core.commands.groups.ParallelDeadlineGroup',
      ParallelGroup: 'dev.nextftc.core.commands.groups.ParallelGroup',
      SequentialGroup: 'dev.nextftc.core.commands.groups.SequentialGroup',
      InstantCommand: 'dev.nextftc.core.commands.utility.InstantCommand',
      LambdaCommand: 'dev.nextftc.core.commands.utility.LambdaCommand',
      SubsystemComponent: 'dev.nextftc.core.components.SubsystemComponent',
      NextFTCOpMode: 'dev.nextftc.ftc.NextFTCOpMode',
      BulkReadComponent: 'dev.nextftc.ftc.components.BulkReadComponent',
    },
  ];

  const V2_IMPORTS = [
    {
      instant: 'static com.pedropathing.ivy.commands.Commands.instant',
      waitMs: 'static com.pedropathing.ivy.commands.Commands.waitMs',
      waitUntil: 'static com.pedropathing.ivy.commands.Commands.waitUntil',
      deadline: 'static com.pedropathing.ivy.groups.Groups.deadline',
      parallel: 'static com.pedropathing.ivy.groups.Groups.parallel',
      sequential: 'static com.pedropathing.ivy.groups.Groups.sequential',
    },
    { Command: 'com.pedropathing.ivy.Command' },
    ROBOT_CODE,
    {
      BulkReadHook: 'dev.nextftc.robot.opmode.BulkReadHook',
      NextAutonomous: 'dev.nextftc.robot.opmode.NextAutonomous',
      NextOpMode: 'dev.nextftc.robot.opmode.NextOpMode',
    },
  ];

  // ----- the commands, spelled for each library -----

  const V1 = {
    imports: V1_IMPORTS,
    delay: (w, seconds) => `new ${w.use('Delay')}(${double(seconds)})`,
    until: (w, test) => `new ${w.use('WaitUntil')}(${test})`,
    timeout: (w, code, seconds) => `${code}.endAfter(${double(seconds)})`,
    after: (w, code, seconds) => `${code}.afterTime(${double(seconds)})`,
    sequence: (w) => `new ${w.use('SequentialGroup')}`,
    parallel: (w) => `new ${w.use('ParallelGroup')}`,
    deadline: (w) => `new ${w.use('ParallelDeadlineGroup')}`,
    instant: (w) => `new ${w.use('InstantCommand')}`,
    passTime: (w) => `new ${w.use('Delay')}(seconds)`,
    lock: (w) => call(`return new ${w.use('ParallelDeadlineGroup')}`, [
      'action',
      `new ${w.use('LambdaCommand')}("Lock wheels").setUpdate(drive::lock).setIsDone(() -> false).requires(drive)`,
    ]),
  };

  const V2 = {
    imports: V2_IMPORTS,
    delay: (w, seconds) => `${w.use('waitMs')}(${milliseconds(seconds)})`,
    until: (w, test) => `${w.use('waitUntil')}(${test})`,
    timeout: (w, code, seconds) => `${code}.raceWith(${w.use('waitMs')}(${milliseconds(seconds)}))`,
    after: (w, code, seconds) => `${w.use('waitMs')}(${milliseconds(seconds)}).then(${code})`,
    sequence: (w) => w.use('sequential'),
    parallel: (w) => w.use('parallel'),
    deadline: (w) => w.use('deadline'),
    instant: (w) => w.use('instant'),
    passTime: (w) => `${w.use('waitMs')}(seconds * 1000)`,
    lock: (w) => `return ${w.use('deadline')}(action, drive.infinite(drive::lock))`,
  };

  // ----- one auto -----

  class Writer {
    constructor(project, sim) {
      this.project = project;
      this.sim = sim;
      this.v2 = project.code.library === 'v2';
      this.lib = this.v2 ? V2 : V1;
      this.className = className(project);
      this.used = new Set();
      this.names = new Names();
      this.actions = new Map();       // Java name -> {label, times, driving}
      this.conditions = new Map();    // Java name -> {label, seconds}
      this.gains = new Map();         // controller numbers -> {name, text}
      this.helpers = new Set();
      this.collect();
    }

    use(name) {
      this.used.add(name);
      return name;
    }

    // Whether a method takes seconds depends on every place that calls it, so this comes first.
    collect() {
      for (const step of this.project.steps) {
        if (step.type === 'action') this.addAction(step, false);
        if (step.type === 'drive') step.actions.forEach((a) => this.addAction(a, true));
        if (step.type === 'wait' && step.mode === 'condition') {
          this.conditions.set(this.conditionName(step), { label: step.condition || step.name, seconds: step.seconds });
        }
      }
    }

    addAction({ name, seconds }, driving) {
      const java = this.actionName(name);
      const known = this.actions.get(java) || { label: name, times: new Set(), driving: false };
      known.times.add(seconds);
      known.driving = known.driving || driving;
      this.actions.set(java, known);
    }

    actionName(name) { return this.names.of('action', name, camel(name)); }

    conditionName(step) {
      const label = step.condition || step.name;
      return this.names.of('condition', label, camel(label));
    }

    // ----- expressions -----

    pose(p) {
      return `${this.use('Pose2d')}.fromInches(${num(p.x, 4)}, ${num(p.y, 4)}, ${this.use('Rotation2d')}.fromDegrees(${num(p.heading, 4)}))`;
    }

    limits(step) {
      const { preset } = step.limits;
      if (preset === 'DEFAULT') return null;      // the constructor without limits uses PATH_MAX_SPEED, ...
      const constants = this.use('DrivetrainConstants');
      if (preset !== 'CUSTOM') return `${constants}.${preset}`;
      const l = SV.project.limitsOf(step, this.project.robot);
      return `new ${constants}.PathConstraints(${[l.maxSpeed, l.lookahead, l.maxAccel, l.turnAccel].map(double).join(', ')})`;
    }

    gainsConstant(step) {
      const key = JSON.stringify(step.gains);
      if (!this.gains.has(key)) {
        const base = upperSnake(step.name);
        const name = this.names.of('PID', step.name, base ? `${base}_PID` : 'MOVE_PID');
        const constants = this.use('DrivetrainConstants');
        const { translation: t, rotation: r } = step.gains;
        const pid = (g) => `new ${constants}.PIDCoefficients(${double(g.kP)}, ${double(g.kI)}, ${double(g.kD)})`;
        this.gains.set(key, {
          name,
          text: `/** Controller numbers for ${inComment(step.name)}. */\n`
            + `private static final ${constants}.DrivetrainPIDConstants ${name} = new ${constants}.DrivetrainPIDConstants(\n`
            + `        ${pid(t)},   // translation\n`
            + `        ${pid(r)},   // rotation\n`
            + `        new ${constants}.Tolerances(${double(t.tolerance)}, 0.01),   // m\n`
            + `        new ${constants}.Tolerances(Math.toRadians(${double(r.tolerance)}), 0.01)\n`
            + ');',
        });
      }
      return this.gains.get(key).name;
    }

    drive(step) {
      if (step.controller === 'pid') {
        const target = this.pose(step.points[step.points.length - 1]);
        return `new ${this.use('PIDToPosition')}(${['drive', target, step.gains && this.gainsConstant(step)].filter(Boolean).join(', ')})`;
      }
      const head = ['drive', this.limits(step)].filter(Boolean).join(', ');
      return `new ${this.use('FollowPath')}(${head},\n${indent(step.points.map((p) => this.pose(p)).join(',\n'), 8)}\n)`;
    }

    driveWithActions(step) {
      const drive = this.drive(step);
      if (!step.actions.length) return drive;
      const parts = [drive, ...step.actions.map((a) => this.sideAction(step, a))];
      return step.endWhen === 'drive'
        ? call(this.lib.deadline(this), parts, 'ends with the drive')
        : call(this.lib.parallel(this), parts);
    }

    actionCall({ name, seconds }) {
      const java = this.actionName(name);
      return `${java}(${this.isTimed(java) ? double(seconds) : ''})`;
    }

    isTimed(java) { return [...this.actions.get(java).times].some((t) => t > 0); }

    sideAction(step, action) {
      const code = this.actionCall(action);
      const point = action.trigger === 'near' && step.points.find((p) => p.id === action.pointId);
      if (point) {
        this.helpers.add('near');
        const test = `() -> near(${num(point.x, 4)}, ${num(point.y, 4)}, ${num(action.radius, 4)})`;
        return `${this.lib.until(this, test)}.then(${code})`;
      }
      return action.trigger === 'time' && action.delay > 0 ? this.lib.after(this, code, action.delay) : code;
    }

    pause(step) {
      let code;
      if (step.type === 'action') code = this.actionCall(step);
      else if (step.mode === 'condition') code = this.lib.until(this, `this::${this.conditionName(step)}`);
      else code = this.lib.delay(this, step.seconds);
      if (!step.lock) return code;
      this.helpers.add('locked');
      return `locked(${code})`;
    }

    step(step) {
      const code = step.type === 'drive' ? this.driveWithActions(step) : this.pause(step);
      return step.timeout === null ? code : this.lib.timeout(this, code, step.timeout);
    }

    // ----- parts of the class -----

    /** Everything after START. Each drive gets its name and its simulated time as a comment. */
    sequence() {
      const { steps } = this.project;
      if (!steps.length) return '// No steps yet';
      const lines = [];
      steps.forEach((step, i) => {
        if (step.type === 'drive') {
          if (i > 0) lines.push('');
          const run = this.sim.steps[i];
          const time = run.start !== null && run.end !== null ? `${num(run.end - run.start, 1)} s` : 'does not end in the simulation';
          lines.push(`// ${inComment(step.name) || 'Drive'}: ${time}`);
        }
        const named = step.type === 'wait' && step.mode === 'time' && !/^(Wait( \d+)?)?$/.test(oneLine(step.name));
        lines.push(this.step(step) + (i < steps.length - 1 ? ',' : '') + (named ? `   // ${inComment(step.name)}` : ''));
      });
      return `${this.lib.sequence(this)}(\n\n${indent(lines.join('\n'), 4)}\n\n).schedule();`;
    }

    actionMethods() {
      const parts = [];
      for (const [name, { label, times, driving }] of this.actions) {
        const timed = this.isTimed(name);
        const plan = [...times].map((t) => (t > 0 ? `${num(t)} s` : 'instant')).join(' or ');
        const doc = `/** ${inComment(label) || name}. Planned: ${plan}.${driving ? ' Runs during a drive, so it must not use the drivetrain.' : ''} */`;
        parts.push(timed
          ? `${doc}\nprivate ${this.use('Command')} ${name}(double seconds) {\n`
            + '    // TODO: return your own command. The auto goes on when it ends\n'
            + `    return ${this.lib.passTime(this)};\n}`
          : `${doc}\nprivate ${this.use('Command')} ${name}() {\n`
            + `    return ${this.lib.instant(this)}(() -> {\n`
            + '        // TODO: your own code, for example intake.setPower(1.0)\n'
            + '    });\n}');
      }
      for (const [name, { label, seconds }] of this.conditions) {
        parts.push(`/** ${inComment(label) || name}. The wait ends when this is true. Planned: ${num(seconds)} s. */\n`
          + `private boolean ${name}() {\n`
          + '    return true;   // TODO: your own check, for example intake.hasBall()\n}');
      }
      return parts.length ? ['// ----- your subsystems: fill these in -----', ...parts] : [];
    }

    helperMethods() {
      const parts = [];
      if (this.helpers.has('near')) {
        parts.push('/** The robot center is closer than `inches` to this point of the field. */\n'
          + 'private boolean near(double xInches, double yInches, double inches) {\n'
          + `    ${this.use('Pose2d')} pose = drive.getPose();\n`
          + '    return Math.hypot(pose.getXInches() - xInches, pose.getYInches() - yInches) < inches;\n}');
      }
      if (this.helpers.has('locked')) {
        const command = this.use('Command');
        parts.push('/** Holds the wheels in an X until `action` ends. */\n'
          + `private ${command} locked(${command} action) {\n${indent(this.lib.lock(this), 4)};\n}`);
      }
      return parts.length ? ['// ----- helpers -----', ...parts] : [];
    }

    savePose(method) {
      if (!this.project.code.savePose) return [];
      const red = this.project.alliance === 'red';
      return [`@Override\npublic void ${method}() {\n`
        + `    ${this.use('PoseStorage')}.save(drive.getPose(), ${red});   // for TeleOp, ${red ? 'red' : 'blue'} alliance\n}`];
    }

    annotation(name, teleOp) {
      const { project } = this;
      const values = [`name = ${inString(project.name || this.className)}`];
      if (oneLine(project.code.group)) values.push(`group = ${inString(project.code.group)}`);
      if (oneLine(project.code.teleOp)) values.push(`${teleOp} = ${inString(project.code.teleOp)}`);
      return `@${this.use(name)}(${values.join(', ')})`;
    }

    doc() {
      const { project, sim } = this;
      const lines = [
        `${inComment(project.name) || this.className}: ${sim.finished ? `${num(sim.duration, 1)} s` : 'does not end'} in the simulation.`,
        'Made with Swerve Visualizer. The spots marked TODO are for your own subsystems.',
      ];
      const presets = new Set(project.steps.filter((s) => s.type === 'drive' && s.controller === 'pursuit').map((s) => s.limits.preset));
      presets.delete('CUSTOM');
      if (presets.size) {
        lines.push('', 'Simulated with these limits (max speed, lookahead, acceleration, corner acceleration; m and s).',
          'With other numbers in DrivetrainConstants the robot drives differently:');
        for (const id of presets) {
          const l = SV.project.limitsOf({ limits: { preset: id } }, project.robot);
          lines.push(`  ${id === 'DEFAULT' ? 'without preset' : id}: ${[l.maxSpeed, l.lookahead, l.maxAccel, l.turnAccel].map((v) => num(v, 4)).join(', ')}`);
        }
      }
      return `/**\n${lines.map((l) => ` * ${l}`.trimEnd()).join('\n')}\n */`;
    }

    imports() {
      const { packageName, codePackage } = this.project.code;
      const groups = this.lib.imports.map((group) => Object.keys(group).filter((name) => this.used.has(name))
        .map((name) => `import ${group[name].replace('{code}', codePackage)};`).sort());
      if (this.v2 && !(codePackage === packageName)) {
        groups[2].unshift(`import ${codePackage}.${this.project.code.robotClass};`);
      }
      return groups.filter((g) => g.length).map((g) => g.join('\n')).join('\n\n');
    }

    text() {
      const head = this.doc();
      const parts = this.v2 ? this.nextOpMode() : this.nextFtcOpMode();
      const [annotation, declaration, ...body] = parts;
      const constants = [...this.gains.values()].map((g) => g.text);
      const members = [...constants, ...body].map((part) => indent(part, 4)).join('\n\n');
      return `package ${this.project.code.packageName};\n\n${this.imports()}\n\n${head}\n${annotation}\n${declaration} {\n\n${members}\n}\n`;
    }

    // ----- NextFTC 1.x -----

    nextFtcOpMode() {
      const drivetrain = this.use('SwerveDrivetrain');
      return [
        this.annotation('Autonomous', 'preselectTeleOp'),
        `public class ${this.className} extends ${this.use('NextFTCOpMode')}`,

        `private ${drivetrain} drive;\n`
        + '// TODO: your subsystems, for example\n'
        + '// private ShooterSubsystem shooter;',

        '@Override\npublic void onInit() {\n'
        + `    drive = new ${drivetrain}(hardwareMap);\n`
        + '    drive.initialize();\n'
        + `    drive.setPose(${this.pose(this.project.start)});   // the robot starts here\n\n`
        + '    // TODO: create your subsystems. Nothing should move before START\n'
        + '    // shooter = new ShooterSubsystem(hardwareMap);\n'
        + '    // shooter.initialize();\n\n'
        + '    addComponents(\n'
        + `            new ${this.use('SubsystemComponent')}(\n`
        + '                    drive\n'
        + '                    // TODO: add your subsystems, for example: , shooter, intake\n'
        + '            ),\n'
        + `            ${this.use('BulkReadComponent')}.INSTANCE\n`
        + '    );\n}',

        '@Override\npublic void onStartButtonPressed() {\n'
        + '    // TODO: put your subsystems in a known state, for example blocker closed\n\n'
        + `${indent(this.sequence(), 4)}\n}`,

        ...this.savePose('onStop'),
        ...this.actionMethods(),
        ...this.helperMethods(),
      ];
    }

    // ----- NextFTC 2 -----

    nextOpMode() {
      const { robotClass } = this.project.code;
      return [
        this.annotation('NextAutonomous', 'preselectTeleop'),
        `public class ${this.className} extends ${this.use('NextOpMode')}`,

        `private final ${this.use('SwerveDrivetrain')} drive;\n`
        + '// TODO: your mechanisms, for example\n'
        + '// private final Shooter shooter;',

        `/** Runs when INIT is pressed. */\npublic ${this.className}(${robotClass} robot) {\n`
        + `    super(robot, ${this.use('BulkReadHook')}.INSTANCE);\n`
        + '    drive = robot.drive;\n'
        + '    drive.initialize(hardwareMap);\n'
        + `    drive.setPose(${this.pose(this.project.start)});   // the robot starts here\n\n`
        + `    // TODO: set up your mechanisms (and list them in ${robotClass}.getMechanisms()). Nothing should move before START\n`
        + '    // shooter = robot.shooter;\n'
        + '    // shooter.initialize(hardwareMap);\n}',

        '@Override\npublic void disabledPeriodic() {\n'
        + '    drive.periodic();   // keeps the pose up to date before START\n}',

        '@Override\npublic void start() {\n'
        + '    // TODO: put your mechanisms in a known state, for example blocker closed\n\n'
        + `${indent(this.sequence(), 4)}\n}`,

        ...this.savePose('end'),
        ...this.actionMethods(),
        ...this.helperMethods(),
      ];
    }
  }

  // ----- file names -----

  const CLASSES = new Set([
    ...[...V1_IMPORTS, ...V2_IMPORTS].flatMap((group) => Object.keys(group)),
    'Override', 'Math', 'Object', 'String', 'System', 'Double', 'Boolean', 'Integer', 'Robot',
  ]);

  /** "Blue 3 cycles" -> Blue3Cycles */
  function classNameFrom(name) {
    const joined = words(name).map(capital).join('') || 'MyAuto';
    return /^\d/.test(joined) ? `Auto${joined}` : joined;
  }

  function className(project) {
    const name = project.code.className || classNameFrom(project.name);
    return CLASSES.has(name) || name === project.code.robotClass || RESERVED.has(name) ? `${name}Auto` : name;
  }

  /** The auto and its mirror image, with names that can't collide. */
  function bothAlliances(project) {
    const twin = SV.project.mirrored(project);
    const sameName = twin.name === project.name;
    const sameClass = className(twin) === className(project);
    return [project, twin].map((p) => {
      const word = capital(p.alliance);
      return {
        ...p,
        name: sameName ? `${word} ${p.name}`.trim() : p.name,
        code: { ...p.code, className: sameClass ? word + className(p) : className(p) },
      };
    });
  }

  const folderOf = (packageName) => `TeamCode/src/main/java/${packageName.replace(/\./g, '/')}`;

  /**
   * The Java files for a project.
   *   options.both   also for the other alliance
   * -> [{name, folder, text, todos, alliance}]
   */
  function files(project, sim, options) {
    const autos = options && options.both ? bothAlliances(project) : [project];
    return autos.map((p, i) => {
      const text = new Writer(p, i === 0 ? sim : SV.simulator.simulate(p)).text();
      return {
        name: `${className(p)}.java`,
        folder: folderOf(p.code.packageName),
        text,
        todos: (text.match(/TODO:/g) || []).length,
        alliance: p.alliance,
      };
    });
  }

  SV.javaExport = { files, className, classNameFrom, folderOf, double };
})(typeof window !== 'undefined' ? window : globalThis);
