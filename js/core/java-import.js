/* Reads the numbers of a robot out of its DrivetrainConstants.java, so nobody has to type them. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { IN, RAD, round, clone } = SV.util;

  /** The text without comments and without what is inside quotes. */
  const strip = (java) => java.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"/g, (part) => (part[0] === '"' ? '""' : ' '));

  /** The arguments of the call whose "(" is at `open`. null if it is never closed. */
  function argumentsAt(text, open) {
    const args = [];
    let depth = 0;
    let from = open + 1;
    for (let i = open; i < text.length; i++) {
      const c = text[i];
      if (c === '(' || c === '{') depth += 1;
      if (c === ')' || c === '}') depth -= 1;
      if (depth === 0) return [...args, text.slice(from, i)];
      if (c === ',' && depth === 1) {
        args.push(text.slice(from, i));
        from = i + 1;
      }
    }
    return null;
  }

  /** The arguments of the first "new Type(...)" in the text. */
  function constructorArguments(text, type) {
    const match = new RegExp(`\\bnew\\s+(?:\\w+\\.)*${type}\\s*\\(`).exec(text);
    return match && argumentsAt(text, match.index + match[0].length - 1);
  }

  /**
   * readConstants(text of the file, robot now) -> {robot, found, missing}
   *   robot     the robot now, with every number the file has
   *   found     names of the constants that were used
   *   missing   names that were not in the file, so the robot keeps its numbers for them
   */
  function readConstants(source, current) {
    const text = strip(source).replace(/\bDrivetrainConstants\s*\.\s*/g, '');
    const names = {};
    for (const match of text.matchAll(/\b(?:double|float|int)\s+([A-Za-z_]\w*)\s*=\s*([^;]+);/g)) {
      const value = SV.expression.evaluate(match[2].trim(), names);
      if (value !== null) names[match[1]] = value;
    }
    const numbers = (args, count) => {
      if (!args || args.length < count) return null;
      const values = args.slice(0, count).map((a) => SV.expression.evaluate(a.trim(), names));
      return values.includes(null) ? null : values;
    };

    const robot = clone(current);
    const found = [];
    const missing = [];
    const take = (name, apply) => {
      if (!(name in names)) {
        missing.push(name);
        return;
      }
      apply(names[name]);
      found.push(name);
    };

    take('WHEEL_BASE_METERS', (v) => { robot.wheelBase = round(v / IN, 4); });
    take('TRACK_WIDTH_METERS', (v) => { robot.trackWidth = round(v / IN, 4); });
    take('MAX_SPEED_MPS', (v) => { robot.maxSpeed = v; });
    take('PATH_MAX_SPEED', (v) => { robot.defaults.maxSpeed = v; });
    take('PATH_LOOKAHEAD', (v) => { robot.defaults.lookahead = v; });
    take('PATH_MAX_ACCEL', (v) => { robot.defaults.maxAccel = v; });
    take('PATH_TURN_ACCEL', (v) => { robot.defaults.turnAccel = v; });
    take('PATH_HANDOFF', (v) => { robot.handoff = v; });
    take('SETTLE_SPEED', (v) => { robot.settleSpeed = v; });
    take('SETTLE_TURN_RATE', (v) => { robot.settleTurnRate = v; });

    // the drivetrain steers with LF_STEER_*, RF_STEER_*, ...; older versions only have STEER_*
    const steer = 'LF_STEER_P' in names ? 'LF_STEER_' : 'STEER_';
    take(`${steer}P`, (v) => { robot.steer.kP = v; });
    take(`${steer}I`, (v) => { robot.steer.kI = v; });
    take(`${steer}D`, (v) => { robot.steer.kD = v; });

    const presets = [];
    for (const match of text.matchAll(/\bPathConstraints\s+([A-Za-z_]\w*)\s*=\s*([^;]+);/g)) {
      const values = numbers(constructorArguments(match[2], 'PathConstraints'), 4);
      if (values) presets.push({ id: match[1], maxSpeed: values[0], lookahead: values[1], maxAccel: values[2], turnAccel: values[3] });
    }
    if (presets.length) {
      robot.presets = presets.sort((a, b) => a.maxSpeed - b.maxSpeed);
      found.push(...presets.map((p) => p.id));
    } else {
      missing.push('PathConstraints presets');
    }

    const pid = /\bautoPIDConstants\s*=\s*([^;]+);/.exec(text);
    const parts = pid && constructorArguments(pid[1], 'DrivetrainPIDConstants');
    if (parts && parts.length === 4) {
      const translation = numbers(constructorArguments(parts[0], 'PIDCoefficients'), 3);
      const rotation = numbers(constructorArguments(parts[1], 'PIDCoefficients'), 3);
      const near = numbers(constructorArguments(parts[2], 'Tolerances'), 1);
      const turned = numbers(constructorArguments(parts[3], 'Tolerances'), 1);
      if (translation && rotation && near && turned) {
        const gains = ([kP, kI, kD], tolerance) => ({ kP, kI, kD, tolerance });
        robot.gains = { translation: gains(translation, near[0]), rotation: gains(rotation, round(turned[0] / RAD, 4)) };
        found.push('autoPIDConstants');
      } else {
        missing.push('autoPIDConstants');
      }
    } else {
      missing.push('autoPIDConstants');
    }

    return { robot: SV.project.readRobot(robot), found, missing };
  }

  SV.javaImport = { readConstants };
})(typeof window !== 'undefined' ? window : globalThis);
