/* Tests of the page's own code. Started by run.py, or by opening tests/index.html in a browser. */
if (typeof load !== 'undefined' || typeof require !== 'undefined') {
  if (typeof load === 'undefined') globalThis.load = (path) => require('vm').runInThisContext(require('fs').readFileSync(path, 'utf8'));
  load('tests/host.js');
}

(function () {
  'use strict';
  const P = SV.project;
  const { clone } = SV.util;

  // ----- a very small test library -----

  let passed = 0;
  const failed = [];
  function test(name, body) {
    try {
      body();
      passed += 1;
    } catch (error) {
      failed.push(`FAIL ${name}\n     ${error.message}`);
    }
  }
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  function equal(got, wanted, what) {
    const [a, b] = [got, wanted].map((v) => JSON.stringify(v));
    check(a === b, `${what || 'value'}: got ${a}, expected ${b}`);
  }
  const near = (got, wanted, tolerance, what) => check(Math.abs(got - wanted) <= tolerance, `${what || 'value'}: got ${got}, expected ${wanted}`);
  function fails(body, pattern) {
    let message = null;
    try { body(); } catch (error) { message = error.message; }
    check(message !== null, 'expected an error');
    check(pattern.test(message), `unexpected error: ${message}`);
  }

  function auto(...drives) {
    const p = P.emptyProject('biobuzz-2026');
    for (const [controller, points, options] of drives) {
      const step = P.makeDrive(p, controller, points.map((xyh) => P.makePoint(...xyh)));
      p.steps.push(Object.assign(step, options));
    }
    return p;
  }
  const exported = (p, options) => SV.javaExport.files(p, SV.simulator.simulate(p), options);
  const problems = (p) => SV.checks.run(p, SV.simulator.simulate(p)).map((c) => `${c.level}: ${c.text}`);

  // ----- numbers -----

  test('numbers are written the short way', () => {
    equal([SV.util.num(12.5), SV.util.num(4), SV.util.num(-0.0001), SV.util.num(1 / 3)], ['12.5', '4', '0', '0.333']);
    equal([181, -180, 540, -90, 0].map(SV.util.normDeg), [-179, 180, 180, -90, 0]);
  });

  test('number fields do arithmetic', () => {
    const { evaluate } = SV.expression;
    near(evaluate('72 - 12.5 / 2'), 65.75, 1e-12);
    near(evaluate('-(3 + 4) * 2'), -14, 1e-12);
    for (const bad of ['', '2 +', '1 / 0', 'alert(1)', 'constructor', '((((']) {
      let value;
      try { value = evaluate(bad); } catch (error) { value = null; }
      check(value === null || value === undefined || !isFinite(value), `"${bad}" gave ${value}`);
    }
  });

  // ----- shapes and fields -----

  test('overlap of a robot and an obstacle', () => {
    const box = SV.geometry.rectPoly({ x0: 0, y0: 0, x1: 10, y1: 10 });
    near(SV.geometry.overlapDepth(SV.geometry.footprint(-4, 5, 0, 10, 10), box), 1, 1e-9);
    equal(SV.geometry.overlapDepth(SV.geometry.footprint(-6, 5, 0, 10, 10), box), 0);
    check(SV.geometry.overlapDepth(SV.geometry.footprint(-6, 5, 45, 10, 10), box) > 1, 'a turned robot reaches further');
  });

  for (const field of SV.fields.list) {
    test(`${field.name}: both alliances get the same field`, () => {
      const key = (points) => points.map(([x, y]) => `${SV.util.num(x, 2)},${SV.util.num(y, 2)}`).sort().join(' ');
      const all = field.obstacles.map((o) => o.points || SV.geometry.rectPoly(o));
      const keys = new Set(all.map(key));
      for (const poly of all) {
        check(keys.has(key(poly.map((p) => SV.geometry.mirrorPoint(p, field.mirror)))), `no mirror image of ${key(poly)}`);
      }
    });

    test(`${field.name}: start presets follow the start rules`, () => {
      for (const preset of field.starts || []) {
        for (const alliance of ['red', 'blue']) {
          const p = P.emptyProject(field.id);
          p.alliance = alliance;
          p.start = SV.fields.startPose(field, preset, alliance, p.robot);
          const broken = SV.checks.startReport(p, field).filter((item) => !item.ok).map((item) => item.problem);
          equal(broken, [], `${preset.name || preset.id} ${alliance}`);
        }
      }
    });
  }

  // ----- projects -----

  test('saving and opening keeps everything', () => {
    const p = SV.example();
    equal(P.read(JSON.parse(JSON.stringify(p))), p);
  });

  test('mirroring twice gives the same auto', () => {
    const p = SV.example();
    equal(P.mirrored(P.mirrored(p)), p);
    equal([P.mirrored(p).name, P.mirrored(p).alliance], ['Red Example', 'red']);
  });

  test('damaged files are repaired or refused', () => {
    fails(() => P.read({}), /not a Swerve Visualizer project/);
    fails(() => P.read(null), /not a Swerve Visualizer project/);
    fails(() => P.read({ app: P.APP_ID, version: 999 }), /newer version/);
    const p = P.read({
      app: P.APP_ID, name: 5, alliance: 'green', start: { x: 'NaN', heading: 725 }, field: '../x',
      robot: { wheelBase: -3, presets: [{ id: 'PATH_A' }, { id: 'x; }' }, null] },
      code: { packageName: 'a b', className: '1x', robotClass: '}' },
      steps: [null, { type: 'drive' }, { type: 'boom' }, { id: 'same', type: 'wait', seconds: 1e9 }, { id: 'same', type: 'action', name: 'A' },
        { type: 'drive', color: 'url(x)', limits: { preset: 'gone' }, points: [{ x: 1e9, y: 2, heading: 0 }] }],
    });
    equal(p.steps.map((s) => s.type), ['wait', 'action', 'drive']);
    check(p.steps[0].id !== p.steps[1].id, 'ids are different');
    equal([p.steps[0].seconds, p.steps[2].points[0].x, p.steps[2].color, p.steps[2].limits.preset], [120, 200, P.COLORS[0], 'CUSTOM']);
    equal([p.robot.wheelBase, p.robot.presets.map((r) => r.id), p.start.heading], [2, ['PATH_A'], 5]);
    equal([p.code.packageName, p.code.className, p.code.robotClass], [P.defaultCode().packageName, '', 'Robot']);
    SV.simulator.simulate(p);
    equal(P.read({ app: P.APP_ID, robot: { presets: [{}] } }).robot.presets, [], 'a preset without a name');
  });

  test('files from an older version get the missing settings', () => {
    const p = P.read({ app: P.APP_ID });
    equal(p.code, P.defaultCode());
    equal(p.robot, P.defaultRobot());
    equal([p.name, p.alliance, p.steps, p.customField], ['Auto', 'blue', [], null]);
  });

  // ----- simulation -----

  test('the example works', () => {
    const p = SV.example();
    const sim = SV.simulator.simulate(p);
    check(sim.finished && sim.duration < 30, `takes ${sim.duration} s`);
    p.steps.forEach((step, i) => { if (step.type === 'drive') check(sim.steps[i].error < 1.5, `${step.name} ends ${sim.steps[i].error} in off`); });
    equal(problems(p).filter((t) => !t.startsWith('info')), []);
  });

  test('timeouts, triggers and actions', () => {
    const p = auto(['pursuit', [[0, 20, -90]], { timeout: 0.5 }], ['pid', [[-10, 60, -90]]]);
    const [first, second] = p.steps;
    second.actions = [
      { ...P.makeSideAction('Late', 0.2), delay: 0.4 },
      { ...P.makeSideAction('Near', 0), trigger: 'near', pointId: second.points[0].id, radius: 6 },
      P.makeSideAction('Long', 3),
    ];
    const sim = SV.simulator.simulate(p);
    near(sim.steps[0].end, 0.5, 0.021, 'timeout');
    check(sim.steps[0].timedOut && !sim.steps[1].timedOut, 'only the first times out');
    const [late, close, long] = sim.events;
    near(late.start - sim.steps[1].start, 0.4, 0.021, 'delay');
    near(late.end - late.start, 0.2, 0.021, 'length');
    check(close.start > sim.steps[1].start && close.start < sim.steps[1].end, 'the near trigger comes during the drive');
    near(sim.steps[1].end - sim.steps[1].start, 3, 0.041, 'a drive with a longer action takes as long as the action');
    second.endWhen = 'drive';
    check(SV.simulator.simulate(p).steps[1].end < long.end, 'unless it ends with the drive');
    check(first.timeout === 0.5, 'the project stays as it was');
  });

  test('a robot that has to turn back does not freeze', () => {
    // Without the lag of the servos, this Park stood still 6 in from its target: the modules were 90 deg off and
    // turned back and forth in every loop.
    const p = SV.example();
    const [first] = p.steps;
    Object.assign(first.points[0], { x: -16, heading: -129 });
    first.points[1].heading = -148.4;
    const sim = SV.simulator.simulate(p);
    p.steps.forEach((step, i) => { if (step.type === 'drive') check(!sim.steps[i].timedOut, `${step.name} times out`); });
  });

  test('a long slow drive is not stuck', () => {
    const p = auto(['pursuit', [[-60, 60, 0], [-50, -60, 0], [-40, 60, 0], [-30, -60, 0], [-20, 60, 0]], { limits: { preset: 'PATH_SLOW' } }]);
    p.field = 'blank';
    const sim = SV.simulator.simulate(p);
    check(sim.finished && sim.duration > 20, `takes ${sim.duration} s`);
  });

  test('new names are not taken yet', () => {
    const p = auto(['pursuit', [[-60, 40, 0]], {}], ['pursuit', [[-40, 40, 0]], {}]);
    equal(p.steps.map((s) => s.name), ['Path 1', 'Path 2']);
    p.steps[0].actions.push(P.makeSideAction(P.nextName(p, 'Action'), 0));
    equal([P.nextName(p, 'Action'), P.nextName(p, 'Move')], ['Action 2', 'Move 1']);
  });

  test('a path can be cut in two', () => {
    const p = auto(['pursuit', [[-60, 40, 0], [-40, 30, 10], [-20, 40, 20]], { timeout: 4, limits: { preset: 'PATH_SLOW' }, endWhen: 'drive' }]);
    const [step] = p.steps;
    const near = (name, pointId) => Object.assign(P.makeSideAction(name, 0), { trigger: 'near', pointId });
    step.actions = [P.makeSideAction('Early', 0), near('First', step.points[0].id), near('Second', step.points[1].id), near('End', null)];
    const id = P.splitPath(p, step.id, step.points[0].id);
    const [a, b] = p.steps;
    equal([p.steps.length, b.id === id, a.points.map((q) => q.x), b.points.map((q) => q.x)], [2, true, [-60], [-40, -20]]);
    equal([a.actions, b.actions].map((list) => list.map((x) => x.name)), [['Early', 'First'], ['Second', 'End']]);
    equal([b.name, b.timeout, b.limits.preset, b.endWhen], ['Path 2', 4, 'PATH_SLOW', 'drive']);
  });

  test('a path that turns straight back is found', () => {
    const report = (...points) => {
      const p = auto(['pursuit', points, {}]);
      p.field = 'blank';
      p.start = { x: 0, y: 60, heading: 0 };
      const sim = SV.simulator.simulate(p);
      return { sim, text: SV.checks.run(p, sim).map((c) => c.text).join(' ') };
    };
    const trapped = report([-60, 60, 0], [-60, 0, 0], [-60, 60, 0]);
    check(!trapped.sim.finished, 'FollowPath gets past the reversal, so this check is no longer needed');
    check(/never finishes.*straight back at waypoint 2.*to the side/.test(trapped.text), trapped.text);
    const aside = report([-60, 60, 0], [-60, 0, 0], [-59, 60, 0]);
    check(aside.sim.finished && !/straight back/.test(aside.text), aside.text);
  });

  test('problems are found', () => {
    const has = (p, pattern) => check(problems(p).some((t) => pattern.test(t)), `no ${pattern} in ${JSON.stringify(problems(p))}`);
    has(auto(['pid', [[0, 80, 0]]]), /error: “Move 1” never finishes/);
    has(auto(['pid', [[0, 80, 0]]]), /into the wall/);
    has(auto(['pursuit', [[0, 40, -90]], { timeout: 0.3 }]), /hits its 0\.3 s timeout/);
    has(auto(['pursuit', [[0, 45, -90]], { limits: { preset: 'CUSTOM', maxSpeed: 3, lookahead: 0.4, maxAccel: 2, turnAccel: 5 } }]), /tops out/);
    const turn = auto(['pid', [[0, 45, 90]]]);
    turn.start = { x: 0, y: 65.75, heading: -90 };
    has(turn, /info: .*turns by about 180°/);
    const wait = auto();
    wait.steps.push({ ...P.makeWait(1), mode: 'condition', condition: 'Ball in' });
    has(wait, /no timeout/);
    const long = auto();
    long.steps.push(P.makeAction('Shoot', 40));
    has(long, /past the 30 s of AUTO/);
  });

  // ----- Java -----

  test('names become Java names', () => {
    const name = SV.javaExport.classNameFrom;
    equal(['Blue 3 cycles', '3 balls', 'Größe', '射撃', 'left-side auto'].map(name), ['Blue3Cycles', 'Auto3Balls', 'Grosse', 'MyAuto', 'LeftSideAuto']);
    const p = auto();
    p.name = 'Follow path';
    equal(SV.javaExport.className(p), 'FollowPathAuto');
    p.code.className = 'Mine';
    equal(SV.javaExport.className(p), 'Mine');
  });

  test('one method per action, with names Java and the libraries allow', () => {
    const p = auto();
    for (const [name, seconds] of [['Shoot', 1], ['Shoot', 0], ['shoot!', 0], ['Stop', 0], ['near', 0], ['射撃', 0], ['吸入', 0]]) p.steps.push(P.makeAction(name, seconds));
    const [{ text }] = exported(p);
    equal(text.match(/private Command (\w+)\(/g).map((m) => m.slice(16, -1)), ['shoot', 'stopAction', 'nearAction', 'action', 'action2']);
    equal(text.match(/shoot\([\d.]*\)/g), ['shoot(1.0)', 'shoot(0.0)', 'shoot(0.0)']);
  });

  test('names from someone else’s file cannot become code', () => {
    const p = auto();
    const evil = '*/ static { evil(); } /* \\u002a/ " \n evil();';
    p.name = evil;
    p.steps.push(P.makeAction(evil, 0), { ...P.makeWait(1), name: evil }, { ...P.makeWait(1), mode: 'condition', condition: evil });
    Object.assign(p.code, { group: evil, teleOp: evil });
    for (const library of ['v1', 'v2']) {
      p.code.library = library;
      const [{ text }] = exported(p);
      const code = text.replace(/"(?:\\.|[^"\\\n])*"/g, '""').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
      check(!/evil\(/.test(code), code);
      check(!/\\u/.test(text.replace(/\\\\/g, '')), 'no unicode escapes');
    }
  });

  test('every subsystem spot is marked', () => {
    for (const [library, spots] of [['v1', 6], ['v2', 5]]) {     // v2 lists the subsystems in its Robot class
      const p = SV.example();
      p.code.library = library;
      const [file] = exported(p);
      equal(file.todos, spots, 'spots');
      equal(file.name, 'BlueExample.java');
      check(file.text.includes('// ----- your subsystems: fill these in -----'), 'section');
      check(file.text.startsWith(`package ${p.code.packageName};\n`), 'package');
      check(!/undefined|NaN|\[object/.test(file.text), 'no leftovers');
    }
  });

  test('both alliances never overwrite each other', () => {
    const p = SV.example();
    equal(exported(p, { both: true }).map((f) => f.name), ['BlueExample.java', 'RedExample.java']);
    p.name = 'Left side';
    equal(exported(p, { both: true }).map((f) => f.name), ['BlueLeftSide.java', 'RedLeftSide.java']);
    p.code.className = 'Mine';
    equal(exported(p, { both: true }).map((f) => f.name), ['BlueMine.java', 'RedMine.java']);
  });

  // ----- robot code -----

  test('the robot code has this robot’s numbers, and they can be read back', () => {
    const p = SV.example();
    Object.assign(p.robot, { wheelBase: 13.25, trackWidth: 11.5, maxSpeed: 1.62, handoff: 0.15 });
    p.robot.gains.translation.kP = 4.25;
    p.robot.presets.push({ id: 'PATH_CRAWL', maxSpeed: 2.5, lookahead: 0.2, maxAccel: 0.8, turnAccel: 1.5 });
    Object.assign(p.code, { library: 'v2', codePackage: 'org.team', robotClass: 'Bee' });
    const files = SV.kit.files(p);
    check(files.some((f) => f.path === 'TeamCode/src/main/java/org/team/Bee.java' && /public class Bee implements NextRobot/.test(f.text)), 'Bee.java');
    check(files.every((f) => !f.text.includes('org.firstinspires.ftc.teamcode')), 'package names');
    const legal = files.filter((f) => /Redistributions of source code must retain/.test(f.text)).map((f) => f.path);
    equal(legal, ['LICENSE.txt', 'THIRD-PARTY-NOTICES.md']);
    const { text } = files.find((f) => f.path.endsWith('DrivetrainConstants.java'));
    const { robot, missing } = SV.javaImport.readConstants(text, P.defaultRobot());
    equal(missing, []);
    equal({ ...robot, name: '' }, { ...clone(p.robot), name: '' });
  });

  test('constants files with other content still work', () => {
    const { readConstants } = SV.javaImport;
    const { robot, found, missing } = readConstants(`
      // public static double PATH_LOOKAHEAD = 9.0;
      /* MAX_SPEED_MPS = 9 */
      public static final double MAX_SPEED_MPS = 60 * 2.54 / 100;
      public static double PATH_MAX_SPEED = 0.75f;`, P.defaultRobot());
    near(robot.maxSpeed, 1.524, 1e-9);
    near(robot.defaults.maxSpeed, 0.75, 1e-9);
    equal(robot.defaults.lookahead, 0.25);
    check(found.length === 2 && missing.length > 3, `${found} / ${missing}`);
  });

  // ----- zip -----

  test('zip files have the right structure', () => {
    const files = [{ path: 'a/Ümlaut.txt', text: 'hello ü' }, { path: 'b.txt', text: '' }];
    const zip = SV.zip(files, new Date(2026, 11, 23, 12, 30));
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    equal(view.getUint32(0, true), 0x04034b50, 'first file');
    const end = zip.length - 22;
    equal([view.getUint32(end, true), view.getUint16(end + 10, true)], [0x06054b50, 2], 'directory');
    equal(view.getUint32(view.getUint32(end + 16, true), true), 0x02014b50, 'directory start');
  });

  // ----- drawing, only in a browser -----

  if (typeof document !== 'undefined') {
    test('fields keep their elements when a panel is drawn again', () => {
      const { section, numberField, toggle } = SV.widgets;
      const panel = document.createElement('div');
      const draw = (value) => SV.vdom.render(panel,
        section('One', null, numberField({ value })), section('Two', null, toggle({ value: true, label: 'On' }), numberField({ value })));
      draw(1);
      const before = [...panel.querySelectorAll('*')];
      draw(2);
      equal(before.filter((el) => !panel.contains(el)).length, 0, 'elements replaced');
      equal([...panel.querySelectorAll('input[type=text]')].map((el) => el.value), ['2', '2']);
    });
  }

  // ----- result -----

  const report = [...failed, `${failed.length ? 'FAIL' : 'ok  '} page code: ${passed} of ${passed + failed.length} tests passed`].join('\n');
  if (typeof document !== 'undefined') document.body.append(Object.assign(document.createElement('pre'), { textContent: report }));
  else print(report);
})();
