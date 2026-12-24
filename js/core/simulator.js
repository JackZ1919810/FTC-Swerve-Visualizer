/*
 * Runs a whole auto: the ported robot code (robot-code.js, nextftc.js) against a simple model of the robot.
 *
 * One loop, in the robot's order:
 *   1. SwerveDrivetrain.periodic(): read the pose, send the module powers decided in the last loop
 *   2. the running command's update() and isDone(), which decide the next module states
 *   3. the robot moves for one loop time
 *
 * Every step starts from wherever the robot really ended up, not from where the plan says it is.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { IN, RAD, clamp } = SV.util;

  const PHYSICS_STEP = 0.005;  // s, at most
  const SCRUB_TIME = 0.02;     // s for the tires to stop sideways sliding of a wheel (when they have the grip)
  const SERVO_TIME = 0.04;     // s for 63 % of a change of the steering speed
  const MAX_SECONDS = 120;
  const STUCK_SECONDS = 15;    // a drive without a timeout that takes this much longer than its distance needs never finishes

  // ----- the robot -----

  /**
   * A rigid robot on four steered wheels.
   *   - Along its rolling direction, each wheel is pulled toward the speed its motor power asks for. The motors
   *     need driveResponse seconds for 63 % of a change; power 0 brakes the same way (BRAKE mode).
   *   - Sideways, the tire resists sliding. That is what turns the robot's motion when a module steers.
   *   - Both together can't exceed the grip of the tire.
   *   - Modules turn at up to steerSpeed. A CR servo gets there well below full power (steerFullPower), but not at once:
   *     otherwise a module that is 90 deg off could turn back and forth forever.
   *   - Walls stop the robot. Other obstacles don't: checks.js reports them instead.
   */
  class RobotModel {
    constructor(robot, constants, start, half) {
      const { sim } = robot;
      this.locations = SV.robotCode.moduleLocations(constants);
      this.maxSpeed = constants.maxSpeed;
      this.response = sim.driveResponse;
      this.grip = sim.grip;                              // m/s^2 with all four tires at their limit
      this.steerSpeed = sim.steerSpeed * RAD;
      this.steerFullPower = sim.steerFullPower;
      this.halfLength = robot.length * IN / 2;
      this.halfWidth = robot.width * IN / 2;
      this.inertia = (this.halfLength * this.halfLength + this.halfWidth * this.halfWidth) / 3;   // per kg
      this.half = half * IN;
      this.x = start.x;
      this.y = start.y;
      this.heading = start.heading;
      this.vx = 0;               // field frame
      this.vy = 0;
      this.omega = 0;
      this.angles = [0, 0, 0, 0];
      this.drive = [0, 0, 0, 0];
      this.steer = [0, 0, 0, 0];
      this.turning = [0, 0, 0, 0];   // speed of the modules, rad/s
    }

    // what the robot code sees
    readPose() { return { x: this.x, y: this.y, heading: SV.robotCode.normalize(this.heading) }; }
    readVelocity() { return { vx: this.vx, vy: this.vy, omega: this.omega }; }
    moduleAngle(i) { return this.angles[i]; }
    setDrivePower(i, power) { this.drive[i] = clamp(power, -1, 1); }
    setSteerPower(i, power) { this.steer[i] = clamp(power / this.steerFullPower, -1, 1); }

    step(seconds) {
      const n = Math.ceil(seconds / PHYSICS_STEP - 1e-9);
      for (let i = 0; i < n; i++) this.substep(seconds / n);
    }

    substep(h) {
      const c = Math.cos(this.heading);
      const s = Math.sin(this.heading);
      const forward = this.vx * c + this.vy * s;         // robot frame
      const left = -this.vx * s + this.vy * c;
      const tireLimit = this.grip / 4;

      // forces per kg of robot
      let fx = 0;
      let fy = 0;
      let torque = 0;
      for (let i = 0; i < 4; i++) {
        this.turning[i] += (this.steer[i] * this.steerSpeed - this.turning[i]) * (1 - Math.exp(-h / SERVO_TIME));
        this.angles[i] += this.turning[i] * h;
        const cw = Math.cos(this.angles[i]);
        const sw = Math.sin(this.angles[i]);
        const [rx, ry] = this.locations[i];
        const wx = forward - this.omega * ry;            // this wheel over the floor
        const wy = left + this.omega * rx;
        const rolling = wx * cw + wy * sw;
        const sliding = -wx * sw + wy * cw;

        let along = (this.drive[i] * this.maxSpeed - rolling) / this.response / 4;
        let across = -sliding / SCRUB_TIME / 4;
        const force = Math.hypot(along, across);
        if (force > tireLimit) {
          along *= tireLimit / force;
          across *= tireLimit / force;
        }
        const wheelX = along * cw - across * sw;
        const wheelY = along * sw + across * cw;
        fx += wheelX;
        fy += wheelY;
        torque += rx * wheelY - ry * wheelX;
      }

      this.vx += (fx * c - fy * s) * h;
      this.vy += (fx * s + fy * c) * h;
      this.omega += torque / this.inertia * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
      this.heading += this.omega * h;
      this.hitWalls();
    }

    hitWalls() {
      const c = Math.abs(Math.cos(this.heading));
      const s = Math.abs(Math.sin(this.heading));
      const roomX = Math.max(0, this.half - (this.halfLength * c + this.halfWidth * s));
      const roomY = Math.max(0, this.half - (this.halfLength * s + this.halfWidth * c));
      if (Math.abs(this.x) > roomX) {
        this.x = Math.sign(this.x) * roomX;
        if (this.vx * this.x > 0) this.vx = 0;
      }
      if (Math.abs(this.y) > roomY) {
        this.y = Math.sign(this.y) * roomY;
        if (this.vy * this.y > 0) this.vy = 0;
      }
    }
  }

  // ----- recording -----

  const CHANNELS = ['x', 'y', 'heading', 'speed', 'omega', 'limit', 'targetX', 'targetY'];

  /** One number per loop for each channel. x, y in inches, heading in rad, speeds in m/s. */
  class Trace {
    constructor(dt, capacity) {
      this.dt = dt;
      this.length = 0;
      for (const name of CHANNELS) this[name] = new Float64Array(capacity);
      this.angles = [0, 1, 2, 3].map(() => new Float64Array(capacity));   // modules, rad from the robot's front
      this.wheels = [0, 1, 2, 3].map(() => new Float64Array(capacity));   // wheel speed the motor asks for, m/s
      this.step = new Int16Array(capacity);
      this.final = new Uint8Array(capacity);   // 1 = the final PID of FollowPath is in control
    }

    trim() {
      for (const name of [...CHANNELS, 'step', 'final']) this[name] = this[name].subarray(0, this.length);
      this.angles = this.angles.map((a) => a.subarray(0, this.length));
      this.wheels = this.wheels.map((w) => w.subarray(0, this.length));
      return this;
    }
  }

  // ----- building the same command tree the export writes -----

  class Builder {
    constructor(project, drivetrain, constants, clock, log) {
      this.project = project;
      this.drivetrain = drivetrain;
      this.constants = constants;
      this.clock = clock;
      this.log = log;
    }

    delay(seconds) { return new SV.nextftc.Delay(seconds, this.clock); }

    /** command.endAfter(seconds) */
    endAfter(command, seconds, record) {
      const race = new SV.nextftc.ParallelRaceGroup(command, this.delay(seconds));
      const stop = race.stop.bind(race);
      race.stop = (interrupted) => {
        if (record && race.running[0]) record.timedOut = true;
        stop(interrupted);
      };
      return race;
    }

    step(step, index) {
      const record = this.log.steps[index];
      let command;
      if (step.type === 'drive') command = this.drive(step);
      else command = this.pause(step);
      if (step.timeout !== null) command = this.endAfter(command, step.timeout, record);
      return this.watched(command, record, index);
    }

    drive(step) {
      const { FollowPath, PIDToPosition } = SV.robotCode;
      const points = step.points.map(SV.project.toMeters);
      const gains = step.gains ? SV.project.gainsInRadians(step.gains) : this.constants.gains;
      const drive = step.controller === 'pid'
        ? new PIDToPosition(this.drivetrain, points[points.length - 1], gains, this.constants, this.clock)
        : new FollowPath(this.drivetrain, SV.project.limitsOf(step, this.project.robot), points, this.constants, this.clock);
      if (!step.actions.length) return drive;
      const Group = step.endWhen === 'drive' ? SV.nextftc.ParallelDeadlineGroup : SV.nextftc.ParallelGroup;
      return new Group(drive, ...step.actions.map((a) => this.sideAction(step, a)));
    }

    /** An action during a drive: waits for its trigger, then runs for its planned time. */
    sideAction(step, action) {
      const event = { stepId: step.id, actionId: action.id, name: action.name, start: null, end: null };
      this.log.events.push(event);
      const run = this.delay(action.seconds);
      const start = run.start.bind(run);
      run.start = () => { event.start = this.log.time(); start(); };
      run.stop = () => { if (event.start !== null && event.end === null) event.end = this.log.time(); };
      const point = action.trigger === 'near' && step.points.find((p) => p.id === action.pointId);
      if (point) {
        const near = new SV.nextftc.WaitUntil(() => {
          const pose = this.drivetrain.getPose();
          return Math.hypot(pose.x / IN - point.x, pose.y / IN - point.y) < action.radius;
        });
        return new SV.nextftc.SequentialGroup(near, run);
      }
      return action.trigger === 'time' && action.delay > 0
        ? new SV.nextftc.SequentialGroup(this.delay(action.delay), run)
        : run;
    }

    /** Waits and actions stand still for their planned time. */
    pause(step) {
      const command = this.delay(step.seconds);
      if (!step.lock) return command;
      return new SV.nextftc.ParallelDeadlineGroup(command, new SV.robotCode.LockWheels(this.drivetrain));
    }

    watched(command, record, index) {
      return {
        start: () => {
          const pose = this.drivetrain.getPose();
          record.start = this.log.time();
          record.from = { x: pose.x / IN, y: pose.y / IN, heading: pose.heading / RAD };
          this.log.current = index;
          command.start();
        },
        update: () => command.update(),
        isDone: () => command.isDone(),
        stop: (interrupted) => {
          const pose = this.drivetrain.getPose();
          record.end = this.log.time();
          record.to = { x: pose.x / IN, y: pose.y / IN, heading: pose.heading / RAD };
          command.stop(interrupted);
        },
      };
    }
  }

  // ----- running it -----

  /**
   * Result:
   *   trace      what the robot did, one sample per loop
   *   duration   seconds until the last command ended
   *   steps      per project step: start, end, timedOut, stuck, error (in, deg), topSpeed (m/s), distance (in)
   *   events     when the actions during a drive started and ended
   */
  function simulate(project) {
    const field = SV.fields.get(project.field);
    const constants = SV.project.robotConstants(project.robot);
    const dt = project.robot.sim.loopMs / 1000;
    const loops = Math.ceil(MAX_SECONDS / dt);

    let loop = 0;
    const EPOCH = 1e9;   // PIDController treats a time of 0 as "not started"
    const loopNanos = Math.round(dt * 1e9);
    const clock = { nanoTime: () => EPOCH + loop * loopNanos };
    const time = () => loop * dt;

    const model = new RobotModel(project.robot, constants, SV.project.toMeters(project.start), field.size / 2);
    const drivetrain = new SV.robotCode.SwerveDrivetrain(constants, model, clock);

    const steps = project.steps.map((step) => ({
      id: step.id, start: null, end: null, timedOut: false, stuck: false, from: null, to: null,
      error: null, headingError: null, topSpeed: 0, distance: 0,
    }));
    const log = { steps, events: [], current: -1, time };
    const trace = new Trace(dt, loops + 1);

    if (!project.steps.length) {
      drivetrain.periodic();
      record(trace, model, drivetrain, -1, NaN);
      return { trace: trace.trim(), duration: 0, steps, events: [], finished: true };
    }

    const speedLimits = project.steps.map((step) => (step.type === 'drive' && step.controller === 'pursuit'
      ? SV.project.limitsOf(step, project.robot).maxSpeed : NaN));
    const patience = project.steps.map((step, i) => stuckAfter(project, step, i));

    const builder = new Builder(project, drivetrain, constants, clock, log);
    const auto = new SV.nextftc.SequentialGroup(...project.steps.map((s, i) => builder.step(s, i)));

    let finished = false;
    for (loop = 0; loop <= loops; loop++) {
      drivetrain.periodic();
      if (loop === 0) auto.start();
      else auto.update();
      record(trace, model, drivetrain, log.current, speedLimits[log.current]);
      if (auto.isDone()) {
        finished = true;
        break;
      }
      if (time() - steps[log.current].start > patience[log.current]) {
        steps[log.current].stuck = true;
        break;
      }
      model.step(dt);
    }
    const duration = Math.min(loop, loops) * dt;
    if (!finished) {
      const pose = drivetrain.getPose();
      steps[log.current].to = { x: pose.x / IN, y: pose.y / IN, heading: pose.heading / RAD };
    }

    trace.trim();
    measure(project, trace, steps);
    return { trace, duration, steps, events: log.events, finished };
  }

  /** Seconds after which a drive without a timeout counts as stuck. */
  function stuckAfter(project, step, index) {
    if (step.type !== 'drive' || step.timeout !== null) return Infinity;
    let length = 0;
    let from = SV.project.poseBefore(project, index);
    for (const p of step.points) {
      length += Math.hypot(p.x - from.x, p.y - from.y) * IN;
      from = p;
    }
    const speed = step.controller === 'pursuit' ? SV.project.limitsOf(step, project.robot).maxSpeed : project.robot.maxSpeed;
    return step.actions.reduce((most, a) => Math.max(most, a.delay + a.seconds + 5), 1.5 * length / speed + STUCK_SECONDS);
  }

  function record(trace, model, drivetrain, stepIndex, speedLimit) {
    const i = trace.length++;
    const overlay = drivetrain.overlay;
    trace.x[i] = model.x / IN;
    trace.y[i] = model.y / IN;
    trace.heading[i] = model.heading;
    trace.speed[i] = Math.hypot(model.vx, model.vy);
    trace.omega[i] = model.omega;
    trace.limit[i] = speedLimit;
    trace.targetX[i] = overlay ? overlay.target.x / IN : NaN;
    trace.targetY[i] = overlay ? overlay.target.y / IN : NaN;
    trace.final[i] = overlay && overlay.final ? 1 : 0;
    trace.step[i] = stepIndex;
    for (let m = 0; m < 4; m++) {
      trace.angles[m][i] = model.angles[m];
      trace.wheels[m][i] = model.drive[m] * model.maxSpeed;
    }
  }

  function measure(project, trace, steps) {
    for (let i = 0; i < trace.length; i++) {
      const record = steps[trace.step[i]];
      if (!record) continue;
      record.topSpeed = Math.max(record.topSpeed, trace.speed[i]);
      if (i > 0) record.distance += Math.hypot(trace.x[i] - trace.x[i - 1], trace.y[i] - trace.y[i - 1]);
    }
    project.steps.forEach((step, i) => {
      if (step.type !== 'drive' || !steps[i].to) return;
      const target = step.points[step.points.length - 1];
      steps[i].error = Math.hypot(steps[i].to.x - target.x, steps[i].to.y - target.y);
      steps[i].headingError = Math.abs(SV.util.normDeg(steps[i].to.heading - target.heading));
    });
  }

  /** The robot at any time, between two loops. */
  function sampleAt(trace, seconds) {
    const at = clamp(seconds / trace.dt, 0, trace.length - 1);
    const i = Math.min(Math.floor(at), trace.length - 1);
    const j = Math.min(i + 1, trace.length - 1);
    const f = at - i;
    const mix = (channel) => channel[i] + (channel[j] - channel[i]) * f;
    return {
      index: i,
      x: mix(trace.x), y: mix(trace.y), heading: mix(trace.heading) / RAD,
      speed: mix(trace.speed), omega: mix(trace.omega),
      targetX: trace.targetX[i], targetY: trace.targetY[i], final: trace.final[i] === 1,
      step: trace.step[i],
      modules: [0, 1, 2, 3].map((m) => ({ angle: mix(trace.angles[m]) / RAD, speed: mix(trace.wheels[m]) })),
    };
  }

  SV.simulator = { simulate, sampleAt, RobotModel, STUCK_SECONDS };
})(typeof window !== 'undefined' ? window : globalThis);
