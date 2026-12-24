/*
 * The autos run.py drives, printed as JSON. For each: the exported Java files with the robot code, the robot's
 * numbers, and where the page says the robot is in every loop.
 *
 * With a DrivetrainConstants.java as the argument: the NextFTC 1 autos for that robot, without robot code.
 */
if (typeof load === 'undefined') globalThis.load = (path) => require('vm').runInThisContext(require('fs').readFileSync(path, 'utf8'));
load('tests/host.js');
const [ownConstants] = typeof process !== 'undefined' ? process.argv.slice(2) : (typeof arguments !== 'undefined' ? arguments : []);

const P = SV.project;
const copy = SV.util.clone;

function auto(name, start) {
  const p = P.emptyProject('biobuzz-2026');
  p.name = name;
  if (start) p.start = start;
  return p;
}

function drive(p, controller, points, options) {
  const step = P.makeDrive(p, controller, points.map((xyh) => P.makePoint(...xyh)));
  p.steps.push(Object.assign(step, options));
  return step;
}

const action = (p, name, seconds, options) => p.steps.push(Object.assign(P.makeAction(name, seconds), options));
const wait = (p, options) => p.steps.push(Object.assign(P.makeWait(0.5), options));
const during = (step, name, seconds, options) => step.actions.push(Object.assign(P.makeSideAction(name, seconds), options));

/** A whole match, like the autos this app was made for. */
function match() {
  const p = auto('Blue match', { x: -53, y: 65.75, heading: 90 });
  const preset = (id, timeout) => ({ limits: { preset: id }, timeout });
  drive(p, 'pid', [[-53, 12.5, 90]], { timeout: 1 });
  action(p, 'Shoot', 1.5);
  drive(p, 'pursuit', [[-65.75, 61.25, 90]], preset('PATH_MEDIUM', 4));
  during(drive(p, 'pursuit', [[-24, 48, 0], [24, 48, 0], [43.5, 24.5, 0]], preset('PATH_FAST', 4.3)), 'Intake off', 0, { delay: 0.5 });
  action(p, 'Shoot', 1.5);
  drive(p, 'pursuit', [[57.5, 24.5, 0]], preset('PATH_SLOW', 2));
  action(p, 'Intake', 1);
  drive(p, 'pid', [[43.5, 24.5, 0]], { timeout: 0.8 });
  action(p, 'Shoot', 1.5);
  drive(p, 'pursuit', [[24, 48, 90], [-24, 48, 90], [-24, 53.5, 90]], preset('PATH_FAST', 4.2));
  drive(p, 'pursuit', [[-24, 60.5, 90]], preset('PATH_SLOW', 1));
  action(p, 'Intake', 1);
  drive(p, 'pid', [[-24, 53.5, 90]], { timeout: 1 });
  drive(p, 'pursuit', [[24, 48, 0], [43.5, 24.5, 0]], preset('PATH_FAST', null));
  action(p, 'Shoot', 1.5);
  drive(p, 'pursuit', [[44, 60, 0]], preset('PATH_FAST', null));
  return p;
}

/** Every option of every step. A condition is always true in the exported file, so here it takes 0 s too. */
function options() {
  const p = auto('All options', { x: 0, y: 40, heading: -90 });
  const custom = { preset: 'CUSTOM', maxSpeed: 1.1, lookahead: 0.33, maxAccel: 1.25, turnAccel: 3.5 };
  const first = drive(p, 'pursuit', [[-20, 45, 180], [-45, 35, 90], [-45, 15, 0]], { name: 'Custom', limits: custom, timeout: 6 });
  during(first, 'Near', 0.4, { trigger: 'near', pointId: first.points[1].id, radius: 5 });
  during(first, 'At once', 0);
  during(first, 'Later', 0.7, { delay: 0.25 });
  wait(p, { seconds: 0.35, lock: true });
  wait(p, { mode: 'condition', condition: 'Ball in', seconds: 0, timeout: 2 });
  wait(p, { mode: 'condition', condition: 'Shooter ready', seconds: 0, lock: true });
  drive(p, 'pursuit', [[-20, 15, 45]], { name: 'Default limits', limits: { preset: 'DEFAULT' } });
  const gains = copy(p.robot.gains);
  Object.assign(gains.translation, { kP: 4.25, kI: 0.1, kD: 0.2, tolerance: 0.05 });
  Object.assign(gains.rotation, { kP: 5, kI: 0.05, tolerance: 4 });
  drive(p, 'pid', [[10, 35, -45]], { name: 'Own numbers', gains, timeout: 3 });
  const slow = drive(p, 'pid', [[-10, 40, 170]], { name: 'Waits for its action' });
  during(slow, 'Long', 3);
  const cut = drive(p, 'pursuit', [[30, 45, 0]], { name: 'Ends its actions', endWhen: 'drive' });
  during(cut, 'Endless', 20);
  during(cut, 'Too late', 1, { delay: 15 });
  action(p, 'Shoot', 0.8, { lock: true, timeout: 0.5 });
  action(p, 'Shoot', 0);
  drive(p, 'pursuit', [[30, 44.95, 0]], { name: 'Hardly moves' });
  drive(p, 'pursuit', [[30, 10, 0], [30, 10, 90], [-30, 10, 90]], { name: 'Same point twice', limits: { preset: 'PATH_MAX' }, timeout: 2.2 });
  drive(p, 'pid', [[-30, 14, 90]], { name: 'After a timeout' });
  return p;
}

/** Another team's robot, with its own packages. */
function otherRobot() {
  const p = match();
  p.name = '12345 left';
  Object.assign(p.robot, { length: 17, width: 16, wheelBase: 13.25, trackWidth: 11.5, maxSpeed: 1.62, handoff: 0.15 });
  Object.assign(p.robot.sim, { loopMs: 13, driveResponse: 0.14, grip: 7, steerSpeed: 420, steerFullPower: 0.5 });
  Object.assign(p.robot.steer, { kP: 0.55, kD: 0.004 });
  Object.assign(p.robot.gains.translation, { kP: 4.5, kD: 0.15 });
  p.robot.presets = [
    { id: 'PATH_MEDIUM', maxSpeed: 1.1, lookahead: 0.35, maxAccel: 1.2, turnAccel: 3 },
    { id: 'PATH_FAST', maxSpeed: 1.5, lookahead: 0.45, maxAccel: 1.8, turnAccel: 4.5 },
    { id: 'PATH_SLOW', maxSpeed: 0.4, lookahead: 0.2, maxAccel: 0.9, turnAccel: 1.8 },
  ];
  p.start = { x: -53, y: 62, heading: 90 };
  Object.assign(p.code, {
    packageName: 'org.firstinspires.ftc.team12345.auto', codePackage: 'org.firstinspires.ftc.team12345',
    robotClass: 'Beekeeper', group: 'Comp "A"', teleOp: 'Main TeleOp', savePose: false,
  });
  return p;
}

/** Text that would break a careless exporter. */
function names() {
  const p = auto('End */ class X {} \\u0022 "quoted" \n new line');
  const bad = ['Stop', 'stop', '3 balls', 'Größe über Ü', '射撃', '*/ int x = "', '\\u002a/ hello', 'class', 'near', 'Drive', 'a b', 'aB', ''];
  bad.forEach((name, i) => action(p, name, i % 2 ? 0.1 : 0));
  const step = drive(p, 'pid', [[0, 60, -90]], { name: '\\u000a */ oops', gains: copy(p.robot.gains), timeout: 5 });
  bad.slice(0, 6).forEach((name) => during(step, name, 0));
  drive(p, 'pid', [[0, 58, -90]], { name: '', gains: { ...copy(p.robot.gains), rotation: { kP: 6, kI: 0, kD: 0.1, tolerance: 2 } }, timeout: 5 });
  bad.forEach((name) => wait(p, { mode: 'condition', condition: name, seconds: 0 }));
  wait(p, { name: '*/ "x', seconds: 0.1 });
  p.code.group = '\\';
  p.code.teleOp = 'Tele"Op\\';
  return p;
}

const samePackage = Object.assign(auto('Follow path'), {});
drive(samePackage, 'pursuit', [[0, 50, -90]]);
Object.assign(samePackage.code, { packageName: 'team', codePackage: 'team' });

const autos = {
  example: SV.example(), match: match(), options: options(), otherRobot: otherRobot(), names: names(), samePackage, empty: auto('Empty'),
};

let own = null;
if (ownConstants) {
  const java = typeof readFile === 'function' ? readFile(ownConstants) : require('fs').readFileSync(ownConstants, 'utf8');
  own = { robot: SV.javaImport.readConstants(java, P.defaultRobot()).robot, codePackage: /package\s+([\w.]+)\.constants\s*;/.exec(java)[1] };
  delete autos.otherRobot;
  for (const project of Object.values(autos)) {
    project.robot = own.robot;
    project.code.codePackage = own.codePackage;
    for (const step of project.steps) {     // presets this robot doesn't have
      if (step.limits && !own.robot.presets.some((r) => r.id === step.limits.preset) && step.limits.preset !== 'CUSTOM') step.limits = { preset: 'DEFAULT' };
    }
  }
}

const cases = [];
for (const [name, project] of Object.entries(autos)) {
  for (const library of own ? ['v1'] : ['v1', 'v2']) {
    const p = P.read(JSON.parse(JSON.stringify({ ...project, code: { ...project.code, library } })));
    const { packageName, codePackage, robotClass } = p.code;
    const kit = own ? [] : SV.kit.files(p).filter((f) => f.path.endsWith('.java'));
    const both = SV.javaExport.files(p, SV.simulator.simulate(p), { both: true });
    both.forEach((file, i) => {
      const run = SV.simulator.simulate(i ? P.mirrored(p) : p);
      const { trace } = run;
      cases.push({
        name: `${name} ${library} ${file.alliance}${own ? ', your own classes' : ''}`,
        library,
        exact: library === 'v1',
        opMode: `${packageName}.${file.name.replace('.java', '')}`,
        codePackage,
        robotClass: library === 'v2' ? `${codePackage}.${robotClass}` : '-',
        steps: p.steps.length,
        loopMs: p.robot.sim.loopMs,
        files: [...kit, { path: `${file.folder}/${file.name}`, text: file.text }],
        numbers: {
          length: p.robot.length, width: p.robot.width, wheelBase: p.robot.wheelBase, trackWidth: p.robot.trackWidth,
          maxSpeed: p.robot.maxSpeed, ...p.robot.sim, fieldSize: SV.fields.get(p.field).size, loops: trace.length,
        },
        finished: run.finished,
        trace: Array.from({ length: trace.length }, (_, k) => [trace.x[k], trace.y[k], trace.heading[k]]),
      });
    });
  }
}
print(JSON.stringify(cases));
