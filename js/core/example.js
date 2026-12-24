/* The auto shown on the first visit. It shows one of everything; it isn't meant to win matches. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};

  function example() {
    const P = SV.project;
    const p = P.emptyProject('biobuzz-2026');
    p.name = 'Blue Example';
    p.start = { x: 0, y: 65.75, heading: -90 };

    const drive = (name, controller, preset, timeout, points) => {
      const step = P.makeDrive(p, controller, points.map((xyh) => P.makePoint(...xyh)));
      Object.assign(step, { name, timeout });
      if (preset) step.limits = { preset };
      p.steps.push(step);
      return step;
    };
    const action = (name, seconds) => p.steps.push(P.makeAction(name, seconds));

    drive('To the hive', 'pursuit', 'PATH_MEDIUM', 4, [[-14, 46, -90], [-42, 30, 0]]);
    action('Shoot', 1.5);
    const pickup = drive('Garden pickup', 'pursuit', 'PATH_SLOW', 5, [[-50, 40, 90], [-61, 52, 135]]);
    pickup.actions.push({ ...P.makeSideAction('Intake on', 0), trigger: 'near', pointId: pickup.points[0].id, radius: 6 });
    p.steps.push({ ...P.makeWait(0.5), name: 'Collect' });
    drive('Back to shoot', 'pid', null, 2, [[-42, 30, 0]]);
    action('Shoot', 1.5);
    drive('Park', 'pursuit', 'PATH_FAST', 4, [[-16, 46, 0], [12, 50, 0], [36, 58, 0]]);
    return p;
  }

  SV.example = example;
})(typeof window !== 'undefined' ? window : globalThis);
