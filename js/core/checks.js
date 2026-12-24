/*
 * Looks for problems in an auto: timeouts that cut a drive short, collisions, start rules, too long for AUTO.
 *
 * Each result: {level: 'error' | 'warn' | 'info', text, stepId, pointId, time, mark}. The ids and time can be null;
 * mark = it happened at one spot, so the field shows a sign there.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { RAD, fixed, normDeg } = SV.util;
  const { footprint, rectPoly, overlapDepth, extents } = SV.geometry;

  const TOUCH = 0.6;           // in: contact this shallow is "touching", not hitting
  const SHORT_WARN = 2;        // in: a timeout that ends a drive this far from its target is worth a warning
  const TURN_WARN = 8;         // deg
  const EITHER_WAY = 172;      // deg: turns this close to 180 can go left or right
  const STRAIGHT_BACK = 179.5; // deg: a corner this sharp puts two segments on the same line
  const SIDE_MARGIN = 1;       // in over the center line before it counts as crossing

  const inches = (v) => `${fixed(v, 1)} in`;
  const secondsText = (v) => `${fixed(v, 1)} s`;
  const shape = (o) => (o.points ? o.points : rectPoly(o));

  /** Name used in messages. */
  const quote = (step) => `“${step.name}”`;

  function run(project, sim) {
    const field = SV.fields.get(project.field);
    const out = [];
    const add = (level, text, extra) => out.push({ level, text, stepId: null, pointId: null, time: null, mark: false, ...extra });

    checkTime(project, sim, field, add);
    checkStart(project, field, add);
    checkSteps(project, sim, add);
    checkMotion(project, sim, field, add);

    const order = { error: 0, warn: 1, info: 2 };
    return out.sort((a, b) => order[a.level] - order[b.level]);
  }

  // ----- time -----

  function checkTime(project, sim, field, add) {
    const over = sim.duration - field.autoSeconds;
    if (over <= 0) return;
    const cut = sim.steps.findIndex((s) => s.end === null || s.end > field.autoSeconds);
    const step = project.steps[cut];
    add('error', `Runs ${secondsText(over)} past the ${field.autoSeconds} s of AUTO. ${step ? `${quote(step)} gets cut off.` : ''}`.trim(),
      { stepId: step ? step.id : null, time: field.autoSeconds });
  }

  // ----- start pose -----

  function checkStart(project, field, add) {
    for (const item of startReport(project, field)) if (!item.ok) add('error', item.problem, { stepId: 'start' });
  }

  /** Every start rule with ok true or false, for the inspector. */
  function startReport(project, field) {
    const { start, robot } = project;
    const body = footprint(start.x, start.y, start.heading, robot.length, robot.width);
    const reach = extents(start.heading, robot.length, robot.width);
    const half = field.size / 2;
    const out = [];
    const item = (ok, label, problem) => out.push({ ok, label, problem });

    const outside = Math.max(Math.abs(start.x) + reach.x, Math.abs(start.y) + reach.y) - half;
    item(outside <= TOUCH, 'Inside the field', `The start pose is ${inches(outside)} through the wall.`);

    const rules = field.rules;
    if (!rules) return out;
    const tag = (rule) => ` (${rule})`;

    if (rules.sides) {
      const over = overLine(body, rules.sides, project.alliance);
      const side = project.alliance === 'red' ? 'red' : 'blue';
      item(over <= 0.1, `On the ${side} side${tag(rules.ownSide)}`,
        `The start pose reaches ${inches(over)} over the center line${tag(rules.ownSide)}.`);
    }
    if (rules.touchWall) {
      const gap = half - Math.max(Math.abs(start.x) + reach.x, Math.abs(start.y) + reach.y);
      item(gap <= 0.5, `Touching the perimeter wall${tag(rules.touchWall)}`,
        `The start pose is ${inches(gap)} away from the nearest wall, but the robot must touch it${tag(rules.touchWall)}.`);
    }
    for (const rule of rules.startClearOf || []) {
      const items = rule.obstacle ? field.obstacles.filter((o) => o.name === rule.obstacle)
        : field.zones.filter((z) => z.name === rule.zone);
      const name = rule.obstacle || rule.zone;
      const hit = items.some((o) => overlapDepth(body, shape(o)) > 0.1);
      item(!hit, `Clear of every ${name}${tag(rule.rule)}`, `The start pose touches a ${name}${tag(rule.rule)}.`);
    }
    if (rules.startSize) {
      const big = Math.max(robot.length, robot.width);
      item(big <= rules.startSize.max, `Fits ${rules.startSize.max} in${tag(rules.startSize.rule)}`,
        `The robot is ${inches(big)} long, over the ${rules.startSize.max} in starting size${tag(rules.startSize.rule)}.`);
    }
    return out;
  }

  /** How far a shape reaches over the center line onto the other side. */
  function overLine(poly, sides, alliance) {
    const axis = sides.axis === 'x' ? 0 : 1;
    const own = alliance === 'red' ? sides.red : -sides.red;
    return Math.max(...poly.map((p) => -own * p[axis]));
  }

  // ----- steps -----

  function checkSteps(project, sim, add) {
    const { robot } = project;
    project.steps.forEach((step, i) => {
      const result = sim.steps[i];
      if (step.type === 'drive') {
        if (result.stuck) {
          add('error', `${quote(step)} never finishes, so nothing after it runs. ${stuckReason(step, result)}`, { stepId: step.id });
        } else if (result.timedOut && (result.error > SHORT_WARN || result.headingError > TURN_WARN)) {
          const turn = result.headingError > TURN_WARN ? ` and ${Math.round(result.headingError)}° off` : '';
          add('warn', `${quote(step)} hits its ${secondsText(step.timeout)} timeout ${inches(result.error)} short of the target${turn}.`,
            { stepId: step.id, time: result.end });
        }
        if (step.controller === 'pursuit') {
          const limits = SV.project.limitsOf(step, robot);
          if (limits.maxSpeed > robot.maxSpeed) {
            add('warn', `${quote(step)} asks for ${fixed(limits.maxSpeed, 2)} m/s, but the drivetrain tops out at ${fixed(robot.maxSpeed, 2)} m/s.`,
              { stepId: step.id });
          }
          const back = straightBack(step, result.from);
          if (back && !result.stuck) {
            add('warn', `${quote(step)} turns straight back at waypoint ${back}, where Pure Pursuit can lose its place. ${BACK_FIX}`,
              { stepId: step.id, pointId: step.points[back - 1].id });
          }
        }
        // both controllers turn the short way from the measured heading
        const turn = result.from ? Math.abs(normDeg(step.points[0].heading - result.from.heading)) : 0;
        if (turn > EITHER_WAY) {
          add('info', `${quote(step)} turns by about 180°, so small errors decide if the robot turns left or right.`
            + `${step.controller === 'pursuit' ? ' A waypoint with a heading in between makes it clear.' : ''}`, { stepId: step.id, time: result.start });
        }
        for (const action of step.actions) checkAction(step, action, sim, add);
      }
      if (step.type === 'wait' && step.mode === 'condition' && step.timeout === null) {
        add('warn', `${quote(step)} has no timeout. If its condition never comes true, the auto stops there.`, { stepId: step.id });
      }
    });
  }

  const BACK_FIX = 'Move that waypoint a little to the side, or right-click it to start a new path there.';

  /**
   * Number of the first waypoint where a path returns on its own line, or 0. FollowPath looks for the closest point on
   * the current and the next segment. When both lie on one line they are equally close, the current one wins, and the
   * robot never gets on.
   */
  function straightBack(step, from) {
    const points = from ? [from, ...step.points] : step.points;
    for (let i = 1; i < points.length - 1; i++) {
      const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
      const [inX, inY, outX, outY] = [b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y];
      if (Math.hypot(inX, inY) < 0.1 || Math.hypot(outX, outY) < 0.1) continue;
      const turn = Math.abs(Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY)) / RAD;
      if (turn > STRAIGHT_BACK) return from ? i : i + 1;
    }
    return 0;
  }

  function stuckReason(step, result) {
    const back = step.controller === 'pursuit' ? straightBack(step, result.from) : 0;
    if (back) return `It turns straight back at waypoint ${back}, and Pure Pursuit can't tell the way there from the way back. ${BACK_FIX}`;
    if (result.error > SHORT_WARN) return `It stays ${inches(result.error)} from its target. Add a timeout or move the target.`;
    if (step.actions.some((a) => a.trigger === 'near')) return 'An action waits for a point the robot never gets close to. Add a timeout.';
    return 'Add a timeout.';
  }

  function checkAction(step, action, sim, add) {
    const event = sim.events.find((e) => e.actionId === action.id);
    const reached = sim.steps.some((s) => s.id === step.id && s.end !== null);
    if (event && event.start === null && reached) {
      add('warn', `“${action.name}” never starts: ${quote(step)} ends first.`, { stepId: step.id });
    }
  }

  // ----- motion: obstacles, walls, the other side -----

  function checkMotion(project, sim, field, add) {
    const { robot } = project;
    const { trace } = sim;
    const obstacles = field.obstacles.map((o) => ({ name: o.name, poly: shape(o), hit: null }));
    const half = field.size / 2;
    const sides = field.rules && field.rules.sides && field.rules.crossing ? field.rules.sides : null;
    let crossing = null;

    // every 40 ms is about 3 in at full speed
    const stride = Math.max(1, Math.round(0.04 / trace.dt));
    for (let i = 0; i < trace.length; i += stride) {
      const heading = trace.heading[i] / RAD;
      const body = footprint(trace.x[i], trace.y[i], heading, robot.length, robot.width);
      const time = i * trace.dt;
      for (const o of obstacles) {
        const depth = overlapDepth(body, o.poly);
        if (depth > TOUCH && (!o.hit || depth > o.hit.depth)) {
          o.hit = { depth, time: o.hit ? o.hit.time : time, step: o.hit ? o.hit.step : trace.step[i] };
        }
      }
      if (sides && !crossing) {
        const over = overLine(body, sides, project.alliance);
        if (over > SIDE_MARGIN) crossing = { time, step: trace.step[i] };
      }
    }

    for (const o of obstacles) {
      if (!o.hit) continue;
      const step = project.steps[o.hit.step];
      add('error', `Hits a ${o.name} at ${secondsText(o.hit.time)}${step ? ` during ${quote(step)}` : ''} (${inches(o.hit.depth)} deep).`,
        { stepId: step ? step.id : null, time: o.hit.time, mark: true });
    }
    if (crossing) {
      const step = project.steps[crossing.step];
      const { rule, text } = field.rules.crossing;
      add('warn', `Drives onto the ${SV.project.other(project.alliance)} side at ${secondsText(crossing.time)} (${rule}). ${text}`,
        { stepId: step ? step.id : null, time: crossing.time, mark: true });
    }

    // targets the walls won't let the robot reach
    for (const step of project.steps) {
      if (step.type !== 'drive') continue;
      step.points.forEach((p, i) => {
        const reach = extents(p.heading, robot.length, robot.width);
        const outside = Math.max(Math.abs(p.x) + reach.x, Math.abs(p.y) + reach.y) - half;
        if (outside > TOUCH) {
          const which = step.points.length > 1 ? `Waypoint ${i + 1} of ${quote(step)}` : `The target of ${quote(step)}`;
          add('warn', `${which} puts the robot ${inches(outside)} into the wall.`, { stepId: step.id });
        }
      });
    }
  }

  SV.checks = { run, startReport };
})(typeof window !== 'undefined' ? window : globalThis);
