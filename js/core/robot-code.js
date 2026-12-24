/*
 * JavaScript port of the robot code, class by class:
 *
 *   util/PIDController, util/DrivetrainPIDController, util/Path, util/SwerveDriveKinematics,
 *   swerve/SwerveModule, swerve/SwerveDrivetrain, commands/FollowPath, commands/PIDToPosition
 *
 * Same names, same order of operations, same units (meters, seconds, radians), so the robot on the page gets
 * the wheel powers the robot on the field would get. tests/java/ checks it against the Java classes loop by loop.
 *
 * If FollowPath or PIDToPosition changes on the robot, change it here too and run the tests.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const PI = Math.PI;

  /** Rotation2d's constructor: radians in (-pi, pi]. */
  function normalize(radians) {
    let n = radians % (2 * PI);
    if (n > PI) n -= 2 * PI;
    else if (n <= -PI) n += 2 * PI;
    return n;
  }

  // ----- util/PIDController -----

  class PIDController {
    /** clock: anything with nanoTime(), like System. */
    constructor(kP, kI, kD, clock) {
      this.kP = kP;
      this.kI = kI;
      this.kD = kD;
      this.clock = clock;
      this.setpoint = 0;
      this.continuous = false;
      this.positionTolerance = 0.05;
      this.reset();
    }

    setTolerance(position) { this.positionTolerance = position; }

    enableContinuousInput(min, max) {
      this.continuous = true;
      this.minInput = min;
      this.maxInput = max;
    }

    calculate(measurement) {
      const currentTime = this.clock.nanoTime() / 1e9;
      if (this.lastTime === 0) this.lastTime = currentTime;
      const dt = currentTime - this.lastTime;

      let error = this.setpoint - measurement;
      if (this.continuous) {
        const range = this.maxInput - this.minInput;
        error %= range;
        if (Math.abs(error) > range / 2) error -= error < 0 ? -range : range;
      }

      this.errorSum += error * dt;
      const errorRate = dt > 0 ? (error - this.lastError) / dt : 0;
      this.lastError = error;
      this.lastTime = currentTime;
      return this.kP * error + this.kI * this.errorSum + this.kD * errorRate;
    }

    atPosition() { return Math.abs(this.lastError) < this.positionTolerance; }

    reset() {
      this.errorSum = 0;
      this.lastError = 0;
      this.lastTime = 0;
    }
  }

  // ----- util/DrivetrainPIDController -----

  class DrivetrainPIDController {
    /** gains: {translation: {kP, kI, kD, tolerance}, rotation: {kP, kI, kD, tolerance}} in meters and radians. */
    constructor(gains, clock) {
      const { translation: t, rotation: r } = gains;
      this.x = new PIDController(t.kP, t.kI, t.kD, clock);
      this.y = new PIDController(t.kP, t.kI, t.kD, clock);
      this.theta = new PIDController(r.kP, r.kI, r.kD, clock);
      this.x.setTolerance(t.tolerance);
      this.y.setTolerance(t.tolerance);
      this.theta.setTolerance(r.tolerance);
      this.theta.enableContinuousInput(-PI, PI);
    }

    calculate(pose, target) {
      this.x.setpoint = target.x;
      this.y.setpoint = target.y;
      this.theta.setpoint = target.heading;
      return {
        vx: this.x.calculate(pose.x),
        vy: this.y.calculate(pose.y),
        omega: this.theta.calculate(pose.heading),
      };
    }

    atPosition() { return this.x.atPosition() && this.y.atPosition() && this.theta.atPosition(); }

    reset() {
      this.x.reset();
      this.y.reset();
      this.theta.reset();
    }
  }

  // ----- util/Path -----

  const MIN_SEGMENT_M = 0.001;   // merge closer points

  /** Straight segments between waypoints ({x, y, heading}). */
  class Path {
    constructor(waypoints) {
      const kept = [];
      for (const p of waypoints) {
        const last = kept.length ? kept[kept.length - 1] : null;
        if (last && Math.hypot(p.x - last.x, p.y - last.y) < MIN_SEGMENT_M) {
          kept[kept.length - 1] = p;   // same spot: later heading wins
        } else {
          kept.push(p);
        }
      }
      this.points = kept;
      this.cumLength = [0];
      for (let i = 1; i < kept.length; i++) {
        this.cumLength[i] = this.cumLength[i - 1] + Math.hypot(kept[i].x - kept[i - 1].x, kept[i].y - kept[i - 1].y);
      }
      this.totalLength = this.cumLength[kept.length - 1];
    }

    numSegments() { return this.points.length - 1; }
    getEnd() { return this.points[this.points.length - 1]; }

    segmentAt(s) {
      let i = 0;
      while (i < this.numSegments() - 1 && this.cumLength[i + 1] < s) i++;
      return i;
    }

    fractionAt(i, s) { return (s - this.cumLength[i]) / (this.cumLength[i + 1] - this.cumLength[i]); }

    pointAt(s) {
      const p = this.points;
      if (this.numSegments() === 0) return { x: p[0].x, y: p[0].y };
      s = Math.max(0, Math.min(this.totalLength, s));
      const i = this.segmentAt(s);
      const f = this.fractionAt(i, s);
      return { x: p[i].x + (p[i + 1].x - p[i].x) * f, y: p[i].y + (p[i + 1].y - p[i].y) * f };
    }

    /** Heading at s, short way between waypoints. */
    headingAt(s) {
      const p = this.points;
      if (this.numSegments() === 0) return p[0].heading;
      s = Math.max(0, Math.min(this.totalLength, s));
      const i = this.segmentAt(s);
      const turn = normalize(p[i + 1].heading - p[i].heading);
      return normalize(p[i].heading + this.fractionAt(i, s) * turn);
    }

    /** Closest point, searching startSeg and the next. */
    projection(x, y, startSeg) {
      const p = this.points;
      if (this.numSegments() === 0) {
        return { s: 0, segment: 0, distance: Math.hypot(x - p[0].x, y - p[0].y) };
      }
      const lastSeg = Math.min(startSeg + 1, this.numSegments() - 1);
      let bestSeg = startSeg;
      let bestT = 0;
      let bestDist = Infinity;
      for (let i = startSeg; i <= lastSeg; i++) {
        const dx = p[i + 1].x - p[i].x;
        const dy = p[i + 1].y - p[i].y;
        let t = ((x - p[i].x) * dx + (y - p[i].y) * dy) / (dx * dx + dy * dy);
        t = Math.max(0, Math.min(1, t));
        const dist = Math.hypot(x - (p[i].x + dx * t), y - (p[i].y + dy * t));
        if (dist < bestDist) {
          bestDist = dist;
          bestSeg = i;
          bestT = t;
        }
      }
      const s = this.cumLength[bestSeg] + bestT * (this.cumLength[bestSeg + 1] - this.cumLength[bestSeg]);
      return { s, segment: bestSeg, distance: bestDist };
    }
  }

  // ----- swerve/SwerveModule -----

  /** Skips hub writes that change (almost) nothing. An exact 0 is always sent. */
  function shouldWrite(value, last, tolerance) {
    if (Number.isNaN(last)) return true;
    if (value === last) return false;
    if (value === 0) return true;
    return Math.abs(value - last) >= tolerance;
  }

  class SwerveModule {
    constructor(index, constants, hardware, clock) {
      this.index = index;
      this.c = constants;
      this.hardware = hardware;
      this.desiredSpeed = 0;
      this.desiredAngle = 0;
      this.lastDrivePower = NaN;
      this.lastSteerPower = NaN;
      this.steering = new PIDController(constants.steer.kP, constants.steer.kI, constants.steer.kD, clock);
      this.steering.enableContinuousInput(-PI, PI);
    }

    getRotation() { return normalize(this.hardware.moduleAngle(this.index)); }

    /** SwerveModuleState.optimize: never steer more than 90 deg, reverse the wheel instead. */
    setDesiredState(speed, angle) {
      const delta = normalize(angle - this.getRotation());
      if (Math.abs(delta) > PI / 2) {
        this.desiredSpeed = -speed;
        this.desiredAngle = normalize(angle + PI);
      } else {
        this.desiredSpeed = speed;
        this.desiredAngle = angle;
      }
    }

    update() {
      const current = this.getRotation();

      // drive scaled by cos(steer error): no sideways scrub while turning
      const angleError = normalize(this.desiredAngle - current);
      const alignment = Math.max(0, Math.cos(angleError));
      const drivePower = this.desiredSpeed / this.c.maxSpeed * alignment;
      if (shouldWrite(drivePower, this.lastDrivePower, this.c.driveWriteTolerance)) {
        this.hardware.setDrivePower(this.index, drivePower);
        this.lastDrivePower = drivePower;
      }

      this.steering.setpoint = this.desiredAngle;
      let steerPower = this.steering.calculate(current);
      steerPower = Math.max(-1, Math.min(1, steerPower));
      steerPower = Math.round(steerPower * 1000) / 1000;
      if (shouldWrite(steerPower, this.lastSteerPower, this.c.steerWriteTolerance)) {
        this.hardware.setSteerPower(this.index, steerPower);
        this.lastSteerPower = steerPower;
      }
    }
  }

  // ----- swerve/SwerveDrivetrain with util/SwerveDriveKinematics -----

  /** Module order everywhere: left front, right front, left rear, right rear. Forward = +x, left = +y. */
  function moduleLocations(constants) {
    const hx = constants.wheelBase / 2;
    const hy = constants.trackWidth / 2;
    return [[hx, hy], [hx, -hy], [-hx, hy], [-hx, -hy]];
  }

  class SwerveDrivetrain {
    constructor(constants, hardware, clock) {
      this.c = constants;
      this.hardware = hardware;
      this.locations = moduleLocations(constants);
      this.modules = this.locations.map((_, i) => new SwerveModule(i, constants, hardware, clock));
      this.headings = [0, 0, 0, 0];   // kinematics: zero speed keeps the last headings
      this.pose = { x: 0, y: 0, heading: 0 };
      this.velocity = { vx: 0, vy: 0, omega: 0 };
      this.overlay = null;            // what the robot sends to Dashboard: {path, target, distance}
    }

    /** Once per loop, before the commands: sensors in, motor powers out. */
    periodic() {
      this.pose = this.hardware.readPose();
      this.velocity = this.hardware.readVelocity();
      for (const m of this.modules) m.update();
    }

    getPose() { return this.pose; }
    getFieldVelocity() { return this.velocity; }
    setPathOverlay(overlay) { this.overlay = overlay; }

    /** Robot-relative speeds -> module states. */
    drive(vx, vy, omega) {
      const speeds = [0, 0, 0, 0];
      if (vx !== 0 || vy !== 0 || omega !== 0) {
        let fastest = 0;
        for (let i = 0; i < 4; i++) {
          const x = vx - this.locations[i][1] * omega;
          const y = vy + this.locations[i][0] * omega;
          speeds[i] = Math.hypot(x, y);
          if (speeds[i] > 1e-6) this.headings[i] = normalize(Math.atan2(y, x));
          fastest = Math.max(fastest, speeds[i]);
        }
        // desaturateWheelSpeeds
        if (fastest > this.c.maxSpeed) {
          for (let i = 0; i < 4; i++) speeds[i] = speeds[i] / fastest * this.c.maxSpeed;
        }
      }
      for (let i = 0; i < 4; i++) this.modules[i].setDesiredState(speeds[i], this.headings[i]);
    }

    driveFieldCentric(vx, vy, omega) {
      const c = Math.cos(this.pose.heading);
      const s = Math.sin(this.pose.heading);
      this.drive(vx * c + vy * s, -vx * s + vy * c, omega);
    }

    /** X-lock: wheels toward the center, speed 0. */
    lock() {
      this.headings = [PI / 4, -PI / 4, -PI / 4, PI / 4];
      for (let i = 0; i < 4; i++) this.modules[i].setDesiredState(0, this.headings[i]);
    }
  }

  // ----- commands/FollowPath -----

  const DIRECTION_MIN_SPEED = 0.05;   // m/s, below = no direction

  const clip = (value, max) => Math.max(-max, Math.min(max, value));

  /** "Settled" test shared by both drive commands. */
  function stopped(drivetrain, constants) {
    const v = drivetrain.getFieldVelocity();
    return Math.hypot(v.vx, v.vy) < constants.settleSpeed && Math.abs(v.omega) < constants.settleTurnRate;
  }

  /** Pure pursuit through every waypoint, then the drivetrain PID settles on the last. */
  class FollowPath {
    /** limits: {maxSpeed, lookahead, maxAccel, turnAccel}; waypoints: {x, y, heading} in meters and radians. */
    constructor(drivetrain, limits, waypoints, constants, clock) {
      this.drivetrain = drivetrain;
      this.limits = limits;
      this.waypoints = waypoints;
      this.c = constants;
      this.clock = clock;
      this.finalPID = new DrivetrainPIDController(constants.gains, clock);
      const rot = constants.gains.rotation;
      this.headingPID = new PIDController(rot.kP, rot.kI, rot.kD, clock);
      this.headingPID.enableContinuousInput(-PI, PI);
    }

    start() {
      this.path = new Path([this.drivetrain.getPose(), ...this.waypoints]);   // waypoint 0 = actual pose
      this.s = 0;
      this.segment = 0;
      this.finalPhase = this.path.numSegments() === 0;
      this.lastVx = 0;
      this.lastVy = 0;
      this.lastNanos = this.clock.nanoTime();
      this.finalPID.reset();
      this.headingPID.reset();
    }

    update() {
      const now = this.clock.nanoTime();
      const dt = Math.min((now - this.lastNanos) / 1e9, 0.05);   // cap after a slow loop
      this.lastNanos = now;

      const { maxSpeed, lookahead, maxAccel, turnAccel } = this.limits;
      const pose = this.drivetrain.getPose();

      // 1. progress (forward only)
      const pr = this.path.projection(pose.x, pose.y, this.segment);
      if (pr.s > this.s) {
        this.s = pr.s;
        this.segment = pr.segment;
      }
      const remaining = this.path.totalLength - this.s;
      if (remaining <= this.c.handoff) this.finalPhase = true;

      let vx;
      let vy;
      let omega;
      let target;
      if (!this.finalPhase) {
        // 2. lookahead point
        target = this.path.pointAt(this.s + lookahead);
        const dx = target.x - pose.x;
        const dy = target.y - pose.y;
        const dist = Math.hypot(dx, dy);

        // 3. cruise, capped by stopping distance
        const speed = Math.min(maxSpeed, Math.sqrt(2 * maxAccel * remaining));
        vx = dist > 1e-6 ? dx / dist * speed : 0;
        vy = dist > 1e-6 ? dy / dist * speed : 0;

        // 4. heading from the waypoints
        this.headingPID.setpoint = this.path.headingAt(this.s);
        omega = this.headingPID.calculate(pose.heading);
      } else {
        // 5. final PID, capped so it never speeds up at handoff
        const end = this.path.getEnd();
        target = { x: end.x, y: end.y };
        const pid = this.finalPID.calculate(pose, end);
        const cap = Math.sqrt(2 * maxAccel * Math.hypot(pose.x - end.x, pose.y - end.y));
        const mag = Math.hypot(pid.vx, pid.vy);
        const scale = mag > cap ? cap / mag : 1;
        vx = pid.vx * scale;
        vy = pid.vy * scale;
        omega = pid.omega;
      }

      // 6. accel limit
      let dvx = vx - this.lastVx;
      let dvy = vy - this.lastVy;
      const lastSpeed = Math.hypot(this.lastVx, this.lastVy);
      if (lastSpeed > DIRECTION_MIN_SPEED) {
        // separate along (speed) and sideways (turning) limits
        const ux = this.lastVx / lastSpeed;
        const uy = this.lastVy / lastSpeed;
        const along = clip(dvx * ux + dvy * uy, maxAccel * dt);
        const side = clip(-dvx * uy + dvy * ux, turnAccel * dt);
        dvx = along * ux - side * uy;
        dvy = along * uy + side * ux;
      } else {
        // nearly stopped: limit the whole change
        const dv = Math.hypot(dvx, dvy);
        const maxDv = maxAccel * dt;
        if (dv > maxDv) {
          dvx *= maxDv / dv;
          dvy *= maxDv / dv;
        }
      }
      this.lastVx += dvx;
      this.lastVy += dvy;

      this.drivetrain.driveFieldCentric(this.lastVx, this.lastVy, omega);
      this.drivetrain.setPathOverlay({ target, distance: pr.distance, final: this.finalPhase });
    }

    isDone() {
      return this.finalPhase && this.finalPID.atPosition() && stopped(this.drivetrain, this.c);
    }

    stop() {
      this.drivetrain.drive(0, 0, 0);
      this.drivetrain.setPathOverlay(null);
    }
  }

  // ----- commands/PIDToPosition -----

  class PIDToPosition {
    constructor(drivetrain, target, gains, constants, clock) {
      this.drivetrain = drivetrain;
      this.target = target;
      this.c = constants;
      this.controller = new DrivetrainPIDController(gains, clock);
    }

    start() { this.controller.reset(); }

    update() {
      const v = this.controller.calculate(this.drivetrain.getPose(), this.target);
      this.drivetrain.driveFieldCentric(v.vx, v.vy, v.omega);
    }

    isDone() { return this.controller.atPosition() && stopped(this.drivetrain, this.c); }

    stop() { this.drivetrain.drive(0, 0, 0); }
  }

  /** The lock command in the exported autos: X-lock until something else ends it. */
  class LockWheels {
    constructor(drivetrain) { this.drivetrain = drivetrain; }
    start() {}
    update() { this.drivetrain.lock(); }
    isDone() { return false; }
    stop() {}
  }

  SV.robotCode = {
    normalize, moduleLocations, PIDController, DrivetrainPIDController, Path, SwerveModule, SwerveDrivetrain,
    FollowPath, PIDToPosition, LockWheels,
  };
})(typeof window !== 'undefined' ? window : globalThis);
